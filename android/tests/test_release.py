import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
def load(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'scripts'/f'{name}.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
ci=load('ci_prepare');play=load('publish_play')

class Response:
    def __init__(self,body=None,status=200): self.body=body or {};self.status_code=status;self.ok=status<400;self.content=b'json'
    def json(self): return self.body
class Session:
    def __init__(self,responses): self.responses=list(responses);self.calls=[]
    def request(self,method,url,**kwargs): self.calls.append((method,url,kwargs));return self.responses.pop(0)

class ReleaseTests(unittest.TestCase):
    def test_versions_increase_and_retries_are_unique(self):
        self.assertLess(ci.version_code(5,1),ci.version_code(5,2))
        self.assertLess(ci.version_code(5,99),ci.version_code(6,1))
        for run,attempt in [(0,1),(1,100),(1,0),(999999999,1)]:
            with self.assertRaises(ValueError): ci.version_code(run,attempt)
    def test_only_internal_track_is_emitted(self):
        body=play.release_body(100101,'completed')
        self.assertEqual(body['track'],'internal');self.assertEqual(body['releases'][0]['versionCodes'],['100101'])
        with self.assertRaises(play.PublishError):play.release_body(1,'inProgress')
    def test_rejects_rollback_across_all_tracks(self):
        with self.assertRaises(play.PublishError):play.ensure_newer(5,{'tracks':[{'track':'production','releases':[{'versionCodes':['7']}]}]})
        play.ensure_newer(8,{'tracks':[{'releases':[{'versionCodes':['7']}]}]})
    def test_failed_upload_never_updates_or_commits_track(self):
        session=Session([Response({'id':'test'}),Response({'tracks':[]}),Response(status=403)])
        with tempfile.NamedTemporaryFile(suffix='.aab') as bundle:
            with self.assertRaises(play.PublishError):play.publish(session,bundle.name,100101,'completed')
        self.assertEqual(len(session.calls),3)
        self.assertFalse(any(':commit' in url for _,url,_ in session.calls))
    def test_disabled_api_reports_stage_without_leaking_google_details(self):
        response = Response({'error': {
            'message': 'Private details for owner@example.com',
            'details': [{'reason': 'SERVICE_DISABLED', 'metadata': {'consumer': 'private-project'}}],
        }}, status=403)
        session = Session([response])
        with self.assertRaises(play.PublishError) as failure:
            play.publish(session, 'unused.aab', 100101, 'completed')
        message = str(failure.exception)
        self.assertIn('create edit failed (HTTP 403)', message)
        self.assertIn('Enable Google Play Developer API', message)
        self.assertNotIn('owner@example.com', message)
        self.assertNotIn('private-project', message)
    def test_mismatching_bundle_version_never_commits(self):
        session=Session([Response({'id':'test'}),Response({'tracks':[]}),Response({'versionCode':2})])
        with tempfile.NamedTemporaryFile(suffix='.aab') as bundle:
            with self.assertRaises(play.PublishError):play.publish(session,bundle.name,100101,'completed')
        self.assertEqual(len(session.calls),3)
    def test_success_uploads_then_validates_then_commits(self):
        session=Session([Response({'id':'test'}),Response({'tracks':[]}),Response({'versionCode':100101}),Response(),Response(),Response()])
        with tempfile.NamedTemporaryFile(suffix='.aab') as bundle:play.publish(session,bundle.name,100101,'draft')
        self.assertTrue(session.calls[-2][1].endswith(':validate'))
        self.assertTrue(session.calls[-1][1].endswith(':commit'))
        self.assertEqual(session.calls[3][2]['json']['releases'][0]['status'],'draft')
    def test_missing_signing_does_not_create_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ,{'RUNNER_TEMP':tmp,'GITHUB_OUTPUT':tmp+'/out'},clear=True):ci.main('signing')
            self.assertEqual(Path(tmp+'/out').read_text(),'ready=false\n')
            self.assertFalse(Path(tmp+'/nocapvocab-upload.jks').exists())
    def test_signing_material_is_private_and_cleaned_up(self):
        import base64
        with tempfile.TemporaryDirectory() as tmp:
            env={'RUNNER_TEMP':tmp,'GITHUB_OUTPUT':tmp+'/out','GITHUB_ENV':tmp+'/env',
                'NCV_KEYSTORE_BASE64':base64.b64encode(b'x'*200).decode(),
                'NCV_STORE_PASSWORD':'test-only','NCV_KEY_ALIAS':'upload','NCV_KEY_PASSWORD':'test-only'}
            with patch.dict(os.environ,env,clear=True):
                ci.main('signing');key=ci.signing_file();self.assertEqual(key.stat().st_mode&0o777,0o600)
                self.assertNotIn('test-only',Path(tmp+'/env').read_text());ci.main('cleanup');self.assertFalse(key.exists())

if __name__=='__main__':unittest.main()
