// Private complete review export. Never use this workbook as a blind packet.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const runtimeModules = process.env.ARTIFACT_TOOL_NODE_MODULES;
if (!runtimeModules) throw new Error('Set ARTIFACT_TOOL_NODE_MODULES to the supported artifact-tool runtime.');
const { Workbook, SpreadsheetFile, FileBlob } = await import(pathToFileURL(require.resolve('@oai/artifact-tool', { paths: [runtimeModules] })));
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const args = process.argv.slice(2);
const outputFlag = args.indexOf('--output');
if (outputFlag < 0 || !args[outputFlag + 1]) throw new Error('Use --output with a new absolute .xlsx path outside the repository.');
const output = path.resolve(args[outputFlag + 1]);
const relative = path.relative(repo, output);
if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('Review workbook must be outside the repository.');
try { await fs.access(output); throw new Error('Output exists; preserving user review. Choose a new explicit destination.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const dataFlag=args.indexOf('--data');
const dataPath=dataFlag>=0?args[dataFlag+1]:process.env.VASTFIX_EVAL_DATA;
if (!dataPath) throw new Error('Provide --data or VASTFIX_EVAL_DATA for the authorized private dataset.');
const data = JSON.parse(await fs.readFile(dataPath, 'utf8'));
const registry = JSON.parse(await fs.readFile(path.join(here, 'sources.json'), 'utf8'));
const reviewer=data.reference_review.reviewer, reviewDate=data.reference_review.review_date;
const reviewDateValue=new Date(reviewDate+'T00:00:00Z');
const byId = new Map(data.descriptions.map(d => [d.description_id, d]));
const byCluster = new Map(data.clusters.map(c => [c.cluster_id, c]));
const book = Workbook.create();
const names = ['Overview', 'Incident_Clusters', 'Descriptions', 'Hard_Negatives', 'Sources', 'Verification_Summary'];
for (const name of names) book.worksheets.add(name);
const col = n => { let s = ''; while (n) { const r = (n-1)%26; s = String.fromCharCode(65+r)+s; n = Math.floor((n-1)/26); } return s; };
const ranges = {};
function table(name, title, headers, rows, widths, editable=[]) {
  const sheet = book.worksheets.getItem(name);
  const endCol = col(headers.length+1), endRow=5+rows.length;
  sheet.showGridLines=false;
  sheet.getRange(`B2:${endCol}${endRow}`).format.font={name:'Helvetica Neue',size:10,color:'#172B3A'};
  sheet.getRange(`B2:${endCol}${endRow}`).format.verticalAlignment='center';
  sheet.getRange('B2').values=[[title]];
  sheet.getRange('B2').format.font={name:'Helvetica Neue',size:14,bold:true,color:'#233B50'};
  sheet.getRange(`B2:${endCol}2`).format.borders={bottom:{style:'thin',color:'#B4C7D5'}};
  sheet.getRange('B3').values=[[name]];
  sheet.getRange(`B5:${endCol}${endRow}`).values=[headers,...rows];
  const t=sheet.tables.add(`B5:${endCol}${endRow}`,true,name.replaceAll('_','')+'Table');
  t.style='TableStyleLight1';t.showFilterButton=true;
  sheet.getRange(`B5:${endCol}5`).format.fill='#F2F2F2';
  sheet.getRange(`B5:${endCol}5`).format.font={name:'Helvetica Neue',size:10,bold:true,color:'#233B50'};
  sheet.getRange(`B5:${endCol}5`).format.horizontalAlignment='center';
  sheet.getRange(`B5:${endCol}${endRow}`).format.wrapText=true;
  sheet.getRange(`B5:${endCol}${endRow}`).format.rowHeight=14;
  widths.forEach((width,i)=>sheet.getRange(`${col(i+2)}:${col(i+2)}`).format.columnWidth=width);
  sheet.getRange('A:A').format.columnWidth=2.83203125;
  for (const c of editable) sheet.getRange(`${c}6:${c}${endRow}`).format.fill='#FFF2CC';
  sheet.getRange(`B5:${endCol}${endRow}`).format.autofitRows();
  sheet.freezePanes.freezeRows(5);sheet.freezePanes.freezeColumns(2);
  ranges[name]={endCol,endRow};
  return sheet;
}
function choices(sheet, columns, values) {for(const c of columns) sheet.getRange(`${c}6:${c}${ranges[sheet.name].endRow}`).dataValidation={rule:{type:'list',values}};}
const plausibility=['PENDING','ACCEPT_AS_REALISTIC_SCENARIO','NEEDS_CORRECTION','REJECT'];
const occurrence=['PENDING','UNVERIFIED','VERIFIED_OBSERVATION'];

const isCP4=data.evaluation_phase==='CP4';
const pending=r=>r.review_origin==='CP4_PENDING';
const reviewed=r=>!pending(r);
const who=r=>reviewed(r)?reviewer:null;
const when=r=>reviewed(r)?reviewDateValue:null;
const decision=r=>pending(r)?null:r.human_status;
const origin=r=>r.review_origin||'CP3_REVIEWED';
const incidentRows=data.clusters.map(c=>[
 c.cluster_id,c.title_vi,c.title_en,c.category_code,c.building,c.floor,c.area,c.object_vi,
 data.descriptions.find(d=>d.cluster_id===c.cluster_id&&d.style==='detailed')?.text||c.failure_vi,c.failure_vi,
 `${c.episode_note}\nScenario start: ${c.simulated_start}`,c.simulated_repaired_at?`Scenario repaired/closed: ${c.simulated_repaired_at}`:'Scenario unresolved',
 c.source_type,c.source_ids.join(', '),c.human_status,'Occurrence UNVERIFIED; equipment, sublocations and event times are scenario metadata.',decision(c),c.occurrence_status,null,null,who(c),when(c),'PENDING_INDEPENDENT_ANNOTATION',origin(c)]);
const inc=table('Incident_Clusters','Cụm sự cố để rà soát',[
 'Cluster ID','Incident title (Vietnamese)','Incident title (English)','Category code','Building','Floor','Area','Specific object or equipment',
 'Detailed incident description (Vietnamese)','Underlying failure or problem','Failure episode information','Scenario repair status',
 'Source type','Source reference','Current verification status','Evidence and limitations','Human plausibility review decision','Actual occurrence verification decision','Reviewer comments','Required corrections','Reference reviewer','Review date','Independent annotation status','Record origin'],
 incidentRows,[22,44,57,18,12,10,28,44,70,55,76,42,16,57,34,70,35,35,55,55,24,16,42,32],['R','S','T','U']);
choices(inc,['R'],plausibility);choices(inc,['S'],occurrence);
const descriptionRows=data.descriptions.map(d=>[d.description_id,d.cluster_id,d.language,d.text,d.category_code,d.building,d.floor,d.area,d.object_detail,d.source_type,d.cluster_id?`REFERENCE: ${d.cluster_id}`:'UNCERTAIN_UNASSIGNED',d.human_status,decision(d),null,null,who(d),when(d),'PENDING_INDEPENDENT_ANNOTATION',origin(d)]);
const des=table('Descriptions','Toàn bộ mô tả tiếng Việt và tiếng Anh',[
 'Description ID','Associated cluster ID','Language','Full original report description','Category code','Building','Floor','Area','Object or equipment','Current source type','Reference label','Current verification status','Human review decision','Reviewer comments','Suggested correction','Reference reviewer','Review date','Independent annotation status','Record origin'],
 descriptionRows,[43,22,12,86,18,12,13,28,48,18,38,35,35,60,60,24,16,42,32],['N','O','P']);
choices(des,['N'],plausibility);
const pairPending=p=>p.case_id.startsWith('CP4-');
const hardRows=data.reference_pairs.map(p=>{const a=byId.get(p.left),b=byId.get(p.right),isNew=pairPending(p);return [p.case_id,a.description_id,b.description_id,a.text,b.text,`${a.building} / ${a.floor||'?'} / ${a.area||'?'}`,`${b.building} / ${b.floor||'?'} / ${b.area||'?'}`,p.label,p.reason,p.focus,isNew?'PENDING_HUMAN_REVIEW':'HUMAN_REVIEWED_REFERENCE',isNew?null:'ACCEPT_REFERENCE',null,isNew?null:reviewer,isNew?null:reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION',isNew?'CP4_PENDING':'CP3_REVIEWED'];});
const hard=table('Hard_Negatives','Cặp khó và đối chiếu đa ngôn ngữ',[
 'Case ID','First description ID','Second description ID','First description','Second description','First location','Second location','Expected reference relationship','Reference explanation','Case focus','Current verification status','Human review decision','Reviewer comments','Reference reviewer','Review date','Independent annotation status','Record origin'],
 hardRows,[18,43,43,80,80,46,46,30,76,39,34,35,60,24,16,42,32],['M','N']);
choices(hard,['M'],['PENDING','ACCEPT_REFERENCE','NEEDS_CORRECTION','REJECT','UNCERTAIN']);
const sourceRows=registry.sources.map(s=>[s.source_id,s.source_type,s.scope||s.source_type,s.branch||'',s.commit||'',s.path||'',s.url||'',data.clusters.filter(c=>c.source_ids.includes(s.source_id)).map(c=>c.cluster_id).join(', '),s.confirmed_by?`${s.confirmed_by}, ${s.confirmed_on}`:(s.sha256||'Context only'),s.permission||'Source context does not establish physical incident occurrence.']);
const src=table('Sources','Nguồn và giới hạn bằng chứng',[
 'Source ID','Source type','Source description','Repository branch','Commit','Repository file path','External URL','Associated cluster IDs','Supporting evidence','Provenance limitations'],
 sourceRows,[29,29,95,46,47,85,65,85,68,85]);
const verificationRows=[...data.clusters.map(c=>[c.cluster_id,'CLUSTER',c.source_type,c.human_status,decision(c),c.occurrence_status,null,null,null,decision(c),who(c),when(c),'PENDING_INDEPENDENT_ANNOTATION',origin(c)]),
 ...data.descriptions.map(d=>[d.description_id,'DESCRIPTION',d.source_type,d.human_status,decision(d),d.occurrence_status,null,null,null,decision(d),who(d),when(d),'PENDING_INDEPENDENT_ANNOTATION',origin(d)])];
const ver=table('Verification_Summary','Quyết định xác minh theo ID',[
 'Item ID','Item type','Current source type','Current verification status','Human plausibility review decision','Actual occurrence verification decision','Evidence/source confirmation','Reviewer comments','Correction required','Final decision','Reference reviewer','Review date','Independent annotation status','Record origin'],
 verificationRows,[43,20,20,36,38,38,70,70,70,38,24,16,42,32],['F','G','H','I','J','K']);
choices(ver,['F'],plausibility);choices(ver,['G'],occurrence);choices(ver,['K'],[...plausibility,'VERIFIED_OBSERVATION']);
for(const [sheet,column]of [[inc,'Y'],[des,'T'],[hard,'R'],[ver,'O']])sheet.getRange(`${column}6:${column}${ranges[sheet.name].endRow}`).conditionalFormats.add('containsText',{text:'CP4_PENDING',format:{fill:'#FFF2CC',font:{color:'#7F6000'}}});
ver.getRange(`F6:K${ranges.Verification_Summary.endRow}`).conditionalFormats.add('containsText',{text:'NEEDS_CORRECTION',format:{fill:'#FCE4D6',font:{color:'#9C0006'}}});
const previousRecords=verificationRows.filter(r=>r[13]!=='CP4_PENDING').length;
const overviewRows=[
 ['Dataset version',data.dataset_version],['Incident clusters',null],['Descriptions linked to incident clusters',null],['Ambiguous unassigned descriptions',null],['All descriptions',null],['Vietnamese descriptions',null],['English descriptions',null],
 ['Source type','Toàn bộ sự cố là SCENARIO; chưa có bằng chứng xác minh xảy ra thực tế.'],
 ['Human review status',isCP4?'Đã giữ review CP3: 16 cụm, 100 mô tả, 26 cặp. Mới CP4: 9 cụm, 58 mô tả, 19 cặp CHỜ bạn review; không tự ghi nhận chấp thuận.':'CP3 đã được Công Thành reference review; double annotation còn chờ.'],
 ['Reference relationship cases',data.reference_pairs.length],['Hard negatives and uncertain cases',data.reference_pairs.filter(p=>p.label!=='DUPLICATE').length],['Manual review decisions entered',null],['Occurrence verification entries',null],
 ['Privacy and review purpose','Workbook riêng có đáp án. Không gửi cho reviewer độc lập hay người phát triển model trước khi hoàn tất thử nghiệm mù.'],
 ['DUPLICATE','Cùng thiết bị/bộ phận VÀ cùng đợt hỏng. Khác cách diễn đạt hoặc ngôn ngữ vẫn có thể trùng.'],
 ['NON_DUPLICATE','Có đủ căn cứ là thiết bị/bộ phận khác hoặc hỏng mới sau sửa thành công. Từ ngữ hoặc vị trí giống nhau chưa đủ để gộp.'],
 ['UNCERTAIN','Thiếu thông tin để xác định thiết bị/đợt hỏng. Không coi nhãn này hay ô trống là NON_DUPLICATE.'],
 ['How to review','Lọc Record origin = CP4_PENDING để xem mục mới; CP3_METADATA_CORRECTED chỉ sửa object_detail tầng 2 thành tầng 4. Đọc nguyên văn trước khi chọn quyết định.'],
 ['Scenario plausibility','ACCEPT_AS_REALISTIC_SCENARIO xác nhận hợp lý và nội dung tham chiếu; không đổi SCENARIO thành OBSERVED.'],
 ['Actual occurrence','Chỉ chọn VERIFIED_OBSERVATION khi có bằng chứng thật và ghi nguồn ở Evidence/source confirmation. Không tự xác nhận firsthand.'],
 ['Corrections','Verification_Summary là bảng quyết định chính để nhập lại. Ghi chính xác văn bản thay thế ở Correction required, giải thích ở Reviewer comments. Các sheet chi tiết hỗ trợ rà soát.'],
 ['Timing and location','A21 khu học ở tầng 4–8 theo xác nhận của Công Thành; giữ vị trí 2H đã review. Thiết bị, tiểu vị trí và mốc thời gian mới đều là scenario; chưa đủ 3–5 tòa xác minh.'],
 ['Independent reviewers','A21: Dương/Sơn, adjudicator Hoàng Anh; 2H: Chúc/Hoàng Anh, adjudicator Dương. Phân công chưa đồng nghĩa đã review; kappa NOT_RUN.'],
 ...data.categories.map(c=>[`Cluster category: ${c.code}`,null]),...['A21','2H'].map(b=>[`Cluster building: ${b}`,null]),
 ['Cluster source: SCENARIO',null],['Occurrence records: UNVERIFIED',null],['Reference reviewer',reviewer],['Reference review date',reviewDateValue],['Reference review outcome','CP3 ACCEPTED_WITH_CORRECTIONS; CP4 PENDING'],
 ['Accepted scenario decisions',null],['Items needing correction',null],['Pending human review records',null],
 ...['4','5','6','7','8'].map(f=>[`A21 learning-area clusters: floor ${f}`,null]),['A21 non-learning restroom clusters: floor 3',null],
 ['Category versus duplicate identity','Có thể biết rõ HVAC/PLUMBING nhưng chưa rõ vị trí/thiết bị để đối chiếu duplicate. Review hai mục tiêu riêng.'],
 ['Pair review','Đọc hai mô tả và Expected reference relationship; mục CP4 là nhãn xây dựng CHƯA được duyệt. Chọn ACCEPT_REFERENCE/NEEDS_CORRECTION/REJECT/UNCERTAIN và ghi lý do.'],
 ['Saving review','Điền và lưu chính workbook này. Không thay ID. Quyết định, người review và thời điểm chỉ được nhập khi bạn thực hiện review thật.']
];
const ov=table('Overview',`VastFix ${isCP4?'CP4':'CP3'} dataset review`,['Measure / guidance','Value / explanation'],overviewRows,[49,125]);
const cell=label=>`C${6+overviewRows.findIndex(r=>r[0]===label)}`;
const iend=ranges.Incident_Clusters.endRow,dend=ranges.Descriptions.endRow,vend=ranges.Verification_Summary.endRow;
const set=(label,formula)=>ov.getRange(cell(label)).formulas=[[formula]];
set('Incident clusters',`=COUNTA(Incident_Clusters!B6:B${iend})`);
set('Descriptions linked to incident clusters',`=COUNTIFS(Descriptions!C6:C${dend},"<>")`);
set('Ambiguous unassigned descriptions',`=COUNTBLANK(Descriptions!C6:C${dend})`);
set('All descriptions',`=COUNTA(Descriptions!B6:B${dend})`);
set('Vietnamese descriptions',`=COUNTIFS(Descriptions!D6:D${dend},"vi")`);
set('English descriptions',`=COUNTIFS(Descriptions!D6:D${dend},"en")`);
// Explicit decision classes keep blank or PENDING entries from counting as a review.
set('Manual review decisions entered',`=COUNTIFS(Verification_Summary!F6:F${vend},"ACCEPT_AS_REALISTIC_SCENARIO")+COUNTIFS(Verification_Summary!F6:F${vend},"NEEDS_CORRECTION")+COUNTIFS(Verification_Summary!F6:F${vend},"REJECT")`);
set('Occurrence verification entries',`=COUNTIFS(Verification_Summary!G6:G${vend},"VERIFIED_OBSERVATION")`);
for(const c of data.categories)set(`Cluster category: ${c.code}`,`=COUNTIFS(Incident_Clusters!E6:E${iend},"${c.code}")`);
for(const b of ['A21','2H'])set(`Cluster building: ${b}`,`=COUNTIFS(Incident_Clusters!F6:F${iend},"${b}")`);
set('Cluster source: SCENARIO',`=COUNTIFS(Incident_Clusters!N6:N${iend},"SCENARIO")`);
set('Occurrence records: UNVERIFIED',`=COUNTIFS(Verification_Summary!G6:G${vend},"UNVERIFIED")`);
set('Accepted scenario decisions',`=COUNTIFS(Verification_Summary!F6:F${vend},"ACCEPT_AS_REALISTIC_SCENARIO")`);
set('Items needing correction',`=COUNTIFS(Verification_Summary!F6:F${vend},"NEEDS_CORRECTION")`);
set('Pending human review records',`=COUNTA(Verification_Summary!B6:B${vend})-${cell('Manual review decisions entered')}`);
for(const f of ['4','5','6','7','8'])set(`A21 learning-area clusters: floor ${f}`,`=COUNTIFS(Incident_Clusters!F6:F${iend},"A21",Incident_Clusters!G6:G${iend},"${f}")`);
set('A21 non-learning restroom clusters: floor 3',`=COUNTIFS(Incident_Clusters!F6:F${iend},"A21",Incident_Clusters!G6:G${iend},"3")`);
for(const [name,range]of [['Incident_Clusters',`W6:W${iend}`],['Descriptions',`R6:R${dend}`],['Hard_Negatives',`P6:P${ranges.Hard_Negatives.endRow}`],['Verification_Summary',`M6:M${vend}`],['Overview',cell('Reference review date')]])book.worksheets.getItem(name).getRange(range).setNumberFormat('yyyy-mm-dd');
// Exercise a new pending input (if any), trace progress, then restore the blank.
const newIndex=verificationRows.findIndex(r=>r[13]==='CP4_PENDING');
if(newIndex>=0){
 const input=ver.getRange(`F${newIndex+6}`);input.values=[['ACCEPT_AS_REALISTIC_SCENARIO']];book.recalculate();
 if(ov.getRange(cell('Manual review decisions entered')).values[0][0]!==previousRecords+1)throw new Error('Review progress did not recalculate');
 input.values=[[null]];
}
book.recalculate();
if(ov.getRange(cell('Incident clusters')).values[0][0]!==data.clusters.length||ov.getRange(cell('All descriptions')).values[0][0]!==data.descriptions.length||ov.getRange(cell('Manual review decisions entered')).values[0][0]!==previousRecords)throw new Error('Review export count mismatch');
const errors=await book.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:20}});
const previews=args.includes('--preview-dir')?path.resolve(args[args.indexOf('--preview-dir')+1]):null;
if(previews){
 await fs.mkdir(previews,{recursive:true});
 for(const name of names){const png=await book.render({sheetName:name,range:name==='Overview'?'B2:C18':'B2:F9',scale:1,format:'png'});await fs.writeFile(path.join(previews,name+'.png'),new Uint8Array(await png.arrayBuffer()));}
 for(const [name,range,label]of [['Incident_Clusters','R5:Y9','Incident_Decisions'],['Descriptions',`M${dend-3}:T${dend}`,'New_Review_Fields'],['Verification_Summary',`D${vend-3}:O${vend}`,'Pending_Verification']]){const png=await book.render({sheetName:name,range,scale:1,format:'png'});await fs.writeFile(path.join(previews,label+'.png'),new Uint8Array(await png.arrayBuffer()));}
}
const xlsx=await SpreadsheetFile.exportXlsx(book);await xlsx.save(output);
await fs.rm(output+'.inspect.ndjson',{force:true});
const reopened=await SpreadsheetFile.importXlsx(await FileBlob.load(output));
if(reopened.worksheets.items.length!==6)throw new Error('Saved sheet count mismatch');
console.log(JSON.stringify({output,sheets:names,clusters:data.clusters.length,descriptions:data.descriptions.length,cases:data.reference_pairs.length,reviewedRecords:previousRecords,pendingRecords:verificationRows.length-previousRecords,formulaErrors:errors.ndjson,ranges},null,2));
