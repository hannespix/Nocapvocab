import {normalize, primaryEnglish, verbForms} from './learning-core.js';
import {compactVerbForms, hasCurrentEducation, monolingualExample} from './education.js';
import {wisdom} from './wisdom.js';

const WIDTH=595.28, HEIGHT=841.89, MARGIN=36, BODY=WIDTH-2*MARGIN, FOOT=41;
const TEXT_GAP=3;
const characterSets=new WeakMap();

export function vocabularyDetails(word, options) {
 const language=word.language||'en';
 const info=word.education?.explanationLanguage===language&&(language!=='fr'||hasCurrentEducation(word))?word.education:null;
 const known=language==='en'?wisdom[normalize(primaryEnglish(word.en)).replace(/^to /,'')]:null;
 const details=[];
 if(options.examples){
  const example=info?.example?monolingualExample(info.example,info.exampleDe||''):known?.[2];
  if(example)details.push(['Beispiel',example]);
  else if(word.context)details.push(['Kontext',word.context]);
  if(info?.exampleDe)details.push(['Deutsch',info.exampleDe]);
 }
 if(options.explanations&&(info?.explanation||known))details.push(['Erklärung',info?.explanation||known[1]]);
 if(options.origin&&info?.wordOrigin)details.push(['Wortherleitung',info.wordOrigin]);
 if(options.grammar){
  const forms=language==='en'?verbForms(word):compactVerbForms(info||{},language).map(form=>form.label+' '+form.text);
  const verb=info?.verbType;
  const type=verb==='regular'?'Regelmäßiges Verb':verb==='irregular'?'Unregelmäßiges Verb':info?.partOfSpeech||known?.[0];
  if(type)details.push(['Wortart',type]);
  if(forms.length)details.push([language==='en'?'Stammformen':'Konjugation',forms.join(language==='en'?' – ':' · ')]);
 }
 return details;
}

function printable(text, font) {
 if(!characterSets.has(font))characterSets.set(font,new Set(font.getCharacterSet()));
 const supported=characterSets.get(font);
 return [...String(text??'').normalize('NFC').replace(/\s+/g,' ').trim()].map(char=>{
  if(supported.has(char.codePointAt(0)))return char;
  const plain=char==='ẞ'?'SS':char.normalize('NFKD').replace(/\p{M}/gu,'');
  return plain&&[...plain].every(c=>supported.has(c.codePointAt(0)))?plain:'?';
 }).join('');
}

function wrap(text, font, size, width) {
 const lines=[];
 let line='';
 const flush=()=>{if(line)lines.push(line);line='';};
 for(const word of printable(text,font).split(' ')){
  const joined=line?line+' '+word:word;
  if(font.widthOfTextAtSize(joined,size)<=width){line=joined;continue;}
  flush();
  for(const char of word){
   if(line&&font.widthOfTextAtSize(line+char,size)>width)flush();
   line+=char;
  }
 }
 flush();
 return lines;
}

function drawLines(page, lines, {x,y,font,size,color,align,width}) {
 for(const line of lines){
  const left=align==='center'?x+(width-font.widthOfTextAtSize(line,size))/2:x;
  page.drawText(line,{x:left,y:y-size,font,size,color});
  y-=size+TEXT_GAP;
 }
}

function sections(entries, fonts, width, size) {
 return entries.map(([label,text])=>({
  label:wrap(label,fonts.bold,8,width),
  text:wrap(text,fonts.regular,size,width)
 }));
}

const sectionHeight=(block,size)=>block.label.length*(8+TEXT_GAP)+block.text.length*(size+TEXT_GAP)+5;

function drawSections(page, blocks, x, y, fonts, palette, size) {
 for(const block of blocks){
  drawLines(page,block.label,{x,y,font:fonts.bold,size:8,color:palette.accent});
  y-=block.label.length*(8+TEXT_GAP);
  drawLines(page,block.text,{x,y,font:fonts.regular,size,color:palette.ink});
  y-=block.text.length*(size+TEXT_GAP)+5;
 }
}

function newPage(doc, title, subtitle, fonts, palette, {compact=false}={}) {
 const page=doc.addPage([WIDTH,HEIGHT]);
 page.drawLine({start:{x:MARGIN,y:HEIGHT-31},end:{x:MARGIN+37,y:HEIGHT-31},thickness:3,color:palette.accent});
 const size=compact?16:23;
 const titleLines=wrap(title,fonts.bold,size,BODY);
 drawLines(page,titleLines,{x:MARGIN,y:HEIGHT-42,font:fonts.bold,size,color:palette.ink});
 const y=HEIGHT-42-titleLines.length*(size+TEXT_GAP)-3;
 const subtitleLines=wrap(subtitle,fonts.regular,9,BODY);
 drawLines(page,subtitleLines,{x:MARGIN,y,font:fonts.regular,size:9,color:palette.muted});
 return {page,top:y-subtitleLines.length*(9+TEXT_GAP)-17};
}

function listPages(doc, data, fonts, palette) {
 const column=Math.floor((BODY-45)/2);
 const subtitle=data.languageName+' / Deutsch · '+data.words.length+' '+(data.words.length===1?'Wort':'Wörter');
 let page,y,bodyTop;
 function start(){
  const header=newPage(doc,data.title,subtitle,fonts,palette);
  page=header.page;y=header.top;
  page.drawRectangle({x:MARGIN,y:y-24,width:BODY,height:24,color:palette.pale});
  drawLines(page,[data.languageName],{x:MARGIN+12,y:y-6,font:fonts.bold,size:10,color:palette.ink});
  drawLines(page,['Deutsch'],{x:MARGIN+column+34,y:y-6,font:fonts.bold,size:10,color:palette.ink});
  y-=26;
  bodyTop=y;
 }
 start();
 for(const [i,word] of data.words.entries()){
  const pair=[wrap(word.en,fonts.bold,12,column),wrap(word.de,fonts.regular,12,column)];
  const pairHeight=Math.max(...pair.map(lines=>lines.length))*(12+TEXT_GAP);
  let detailSize=10,blocks,height;
  do{
   blocks=sections(word.details,fonts,BODY-24,detailSize);
   height=pairHeight+blocks.reduce((n,b)=>n+sectionHeight(b,detailSize),0)+15;
   if(height<=bodyTop-FOOT||detailSize===7)break;
   detailSize--;
  }while(true);
  if(y-height<FOOT)start();
  if(i%2===0)page.drawRectangle({x:MARGIN,y:y-height,width:BODY,height,color:palette.paper});
  drawLines(page,pair[0],{x:MARGIN+12,y:y-7,font:fonts.bold,size:12,color:palette.ink});
  drawLines(page,pair[1],{x:MARGIN+column+34,y:y-7,font:fonts.regular,size:12,color:palette.ink});
  drawSections(page,blocks,MARGIN+12,y-pairHeight-9,fonts,palette,detailSize);
  y-=height;
  page.drawLine({start:{x:MARGIN,y},end:{x:WIDTH-MARGIN,y},thickness:.45,color:palette.rule});
 }
}

function cardContent(word, front, width, fonts, big=false, detailSize=9) {
 const inset=width-30,size=big?18:14;
 const prompt=wrap(word[front],fonts.bold,19,inset);
 const answer=wrap(word[front==='de'?'en':'de'],fonts.bold,size,inset);
 const details=sections(word.details,fonts,inset,detailSize);
 return {
  prompt,answer,details,size,detailSize,
  frontHeight:prompt.length*(19+TEXT_GAP)+28,
  backHeight:answer.length*(size+TEXT_GAP)+details.reduce((n,b)=>n+sectionHeight(b,detailSize),0)+33
 };
}

function cardPages(doc, data, fonts, palette) {
 const front=data.front==='de'?'de':'en', gap=10;
 const sheetSubtitle=(side,sheet)=>side+' · Bogen '+sheet+' · A4, tatsächliche Größe, lange Kante';
 const top=HEIGHT-42-wrap(data.title,fonts.bold,16,BODY).length*(16+TEXT_GAP)-3-12-17;
 const sheetHeight=top-FOOT;
 for(let offset=0,sheet=1;offset<data.words.length;sheet++){
  let layout;
  for(const [cols,rows,detailSize] of [[2,3,9],[2,2,9],[2,1,9],[1,1,9],[1,1,7]]){
   const width=(BODY-gap*(cols-1))/cols,height=(sheetHeight-gap*(rows-1))/rows;
   const cards=data.words.slice(offset,offset+cols*rows).map(word=>cardContent(word,front,width,fonts,rows===1,detailSize));
   layout={cols,width,height,cards};
   if(cards.every(card=>Math.max(card.frontHeight,card.backHeight)<=height))break;
  }
  for(const reverse of [false,true]){
   const {page}=newPage(doc,data.title,sheetSubtitle(reverse?'Rückseiten':'Vorderseiten',sheet),fonts,palette,{compact:true});
   for(const [i,card] of layout.cards.entries()){
    const column=i%layout.cols,row=Math.floor(i/layout.cols);
    const x=MARGIN+(reverse?layout.cols-1-column:column)*(layout.width+gap);
    const y=top-row*(layout.height+gap);
    page.drawRectangle({x,y:y-layout.height,width:layout.width,height:layout.height,borderWidth:.65,borderColor:palette.muted,borderDashArray:[3,3]});
    if(reverse){
     drawLines(page,card.answer,{x:x+15,y:y-15,font:fonts.bold,size:card.size,color:palette.ink});
     drawSections(page,card.details,x+15,y-19-card.answer.length*(card.size+TEXT_GAP),fonts,palette,card.detailSize);
    }else{
     drawLines(page,card.prompt,{x:x+15,y:y-(layout.height-card.prompt.length*(19+TEXT_GAP))/2,
      font:fonts.bold,size:19,color:palette.ink,align:'center',width:layout.width-30});
    }
   }
  }
  offset+=layout.cards.length;
 }
}

export async function buildVocabularyPdf({title,language,words,format,front,details={}}, {PDFDocument,StandardFonts,rgb}) {
 if(!words.length)throw Error('Wähle mindestens ein Wort aus.');
 const doc=await PDFDocument.create();
 doc.setTitle(title);
 doc.setCreator('Vocapybara');
 const [regular,bold]=await Promise.all([doc.embedFont(StandardFonts.Helvetica),doc.embedFont(StandardFonts.HelveticaBold)]);
 const fonts={regular,bold};
 const palette={accent:rgb(.03,.37,.38),ink:rgb(.09,.12,.17),muted:rgb(.33,.37,.41),
  pale:rgb(.91,.96,.95),paper:rgb(.97,.98,.985),rule:rgb(.81,.85,.86)};
 const data={title,languageName:language==='fr'?'Französisch':'Englisch',front,
  words:words.map(word=>({en:word.en,de:word.de,details:vocabularyDetails(word,details)}))};
 if(format==='cards')cardPages(doc,data,fonts,palette);
 else listPages(doc,data,fonts,palette);
 const pages=doc.getPages();
 pages.forEach((page,i)=>{
  page.drawLine({start:{x:MARGIN,y:32},end:{x:WIDTH-MARGIN,y:32},thickness:.5,color:palette.rule});
  drawLines(page,[`Vocapybara · ${i+1} / ${pages.length}`],{x:MARGIN,y:27,font:regular,size:8,color:palette.muted});
 });
 return doc.save();
}
