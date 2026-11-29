package de.pix.nocapvocab.lernen;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;

final class OfflineDictation implements RecognitionListener {
    static final int PERMISSION_REQUEST = 43;
    interface Result {
        void send(int id, String status, String text);
    }

    private final LearnActivity activity;
    private final Result result;
    private SpeechRecognizer recognizer;
    private String language;
    private int requestId;
    private boolean pending;

    OfflineDictation(LearnActivity activity, Result result) {
        this.activity = activity;
        this.result = result;
    }

    void listen(int id, String requested) {
        cancel();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || !SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
            result.send(id, "unavailable", "");
            return;
        }
        requestId = id;
        language = "fr-FR".equals(requested) || "de-DE".equals(requested) ? requested : "en-GB";
        pending = true;
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            begin();
        } else {
            activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, PERMISSION_REQUEST);
        }
    }

    void permissionResult(int request, int[] grants) {
        if (request != PERMISSION_REQUEST || !pending) return;
        if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) begin();
        else finish("not-allowed", "");
    }

    @SuppressLint("MissingPermission")
    private void begin() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity);
            recognizer.setRecognitionListener(this);
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            recognizer.startListening(intent);
        } catch (RuntimeException exception) {
            finish("unavailable", "");
        }
    }

    void cancel() {
        pending = false;
        SpeechRecognizer active = recognizer;
        recognizer = null;
        if (active != null) active.destroy();
    }

    private void finish(String status, String text) {
        if (!pending) return;
        int id = requestId;
        cancel();
        result.send(id, status, text);
    }

    @Override public void onReadyForSpeech(Bundle params) {}
    @Override public void onBeginningOfSpeech() {}
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onPartialResults(Bundle results) {}
    @Override public void onEvent(int eventType, Bundle params) {}

    @Override public void onError(int error) {
        finish(error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                ? "no-match" : "unavailable", "");
    }

    @Override public void onResults(Bundle results) {
        ArrayList<String> phrases = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (phrases == null || phrases.isEmpty()) finish("no-match", "");
        else finish("ok", phrases.get(0));
    }
}
