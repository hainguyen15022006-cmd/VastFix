// Private complete review export. Never use this workbook as a blind packet.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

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
// Resolve existing ancestors, including junctions. Private exports are forbidden
// in ANY checkout, even an unrelated or detached worktree outside this repo.
async function assertExternalDirectory(directory){
 const relative=path.relative(repo,directory);
 if(!relative.startsWith('..')&&!path.isAbsolute(relative))throw new Error('Private export directory must be outside the repository.');
 let ancestor=directory;
 while(true){
  const real=await fs.realpath(ancestor).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
  if(real){
    let parent=real;
    while(true){
      try{await fs.access(path.join(parent,'.git'));throw new Error('Private export has a Git worktree ancestor.');}catch(error){if(error.code!=='ENOENT')throw error;}
      const next=path.dirname(parent);if(next===parent)break;parent=next;
    }
    break;
  }
  const next=path.dirname(ancestor);if(next===ancestor)break;ancestor=next;
 }
}
await assertExternalDirectory(path.dirname(output));
const previewFlag=args.indexOf('--preview-dir');
if(previewFlag>=0){
 if(!args[previewFlag+1]||args[previewFlag+1].startsWith('--'))throw new Error('Provide an external directory after --preview-dir.');
 await assertExternalDirectory(path.resolve(args[previewFlag+1]));
}
const relative = path.relative(repo, output);
if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('Review workbook must be outside the repository.');
try { await fs.access(output); throw new Error('Output exists; preserving user review. Choose a new explicit destination.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const importLabels=args.indexOf('--labels-to-csv');
if(importLabels>=0){
 const input=args[importLabels+1];const raw=await fs.readFile(input);
 const saved=await SpreadsheetFile.importXlsx(await FileBlob.load(input));
 const matrix=saved.worksheets.getItem('Pair_Review').getUsedRange().values;
 const index=matrix.findIndex(row=>row.includes('Pair ID'));if(index<0)throw new Error('Pair review header missing');
 const headers=matrix[index];const mapping={'Pair ID':'pair_id','Dataset SHA-256':'dataset_sha256','Label':'label','Reason':'reason','Reviewer':'reviewer','Reviewed at, ISO timezone':'reviewed_at','Blindness confirmation':'blindness_confirmation'};
 for(const key of Object.keys(mapping))if(!headers.includes(key))throw new Error('Missing review column: '+key);
 const fields=Object.values(mapping);const rows=matrix.slice(index+1).filter(row=>row[headers.indexOf('Pair ID')]).map(row=>Object.keys(mapping).map(key=>row[headers.indexOf(key)]??''));
 const csvCell=value=>{const s=String(value);return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
 await fs.writeFile(output,[fields,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n','utf8');
 const rawDir=path.join(path.dirname(output),'raw-workbooks');await fs.mkdir(rawDir,{recursive:true});
 const rawPath=path.join(rawDir,createHash('sha256').update(raw).digest('hex')+'.xlsx');
 try{await fs.writeFile(rawPath,raw,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}
 console.log(JSON.stringify({rows:rows.length,output,rawWorkbookPreserved:true}));process.exit(0);
}
const blindFlag=args.indexOf('--blind-pairs');
if(blindFlag>=0){
 const packet=JSON.parse(await fs.readFile(args[blindFlag+1],'utf8'));
 const checksum=args[args.indexOf('--dataset-sha256')+1];
 if(!/^[a-f0-9]{64}$/.test(checksum||''))throw new Error('Provide the exact --dataset-sha256.');
 const wb=Workbook.create();const sh=wb.worksheets.add('Pair_Review');const inst=wb.worksheets.add('Instructions');
 const headers=['Pair ID','Left description','Right description','Languages','Left location','Right location','Label','Reason','Reviewer','Reviewed at, ISO timezone','Blindness confirmation','Dataset SHA-256'];
 const rows=packet.map(p=>[p.pair_id,p.left_text,p.right_text,p.languages,p.left_location.join(' / '),p.right_location.join(' / '),null,null,null,null,null,checksum]);
 for(const [sheet,title,last,lastRow]of[[sh,'Independent comparison review','M',rows.length+5],[inst,'Hướng dẫn review độc lập','C',13]]){
  sheet.showGridLines=false;sheet.getRange(`B2:${last}${lastRow}`).format={font:{name:'Helvetica Neue',size:10},verticalAlignment:'center',wrapText:true};
  sheet.getRange('A:A').format.columnWidth=2.83203125;sheet.getRange('B2').values=[[title]];sheet.getRange('B2').format.font={name:'Helvetica Neue',size:14,bold:true,color:'#233B50'};
  sheet.getRange(`B2:${last}2`).format.borders={bottom:{style:'thin',color:'#B4C7D5'}};sheet.getRange('B3').values=[[sheet.name]];
 }
 sh.getRange(`B5:M${rows.length+5}`).values=[headers,...rows];sh.tables.add(`B5:M${rows.length+5}`,true,'BlindPairs');
 sh.getRange('B5:M5').format.fill='#F2F2F2';sh.getRange('B5:M5').format.horizontalAlignment='center';
 const widths=[43,85,85,15,50,50,28,65,28,32,35,70];widths.forEach((w,i)=>sh.getRangeByIndexes(0,i+1,rows.length+5,1).format.columnWidth=w);
 sh.getRange(`H6:L${rows.length+5}`).format.fill='#FFF2CC';
 sh.getRange(`H6:H${rows.length+5}`).dataValidation={rule:{type:'list',values:['DUPLICATE','NON_DUPLICATE','UNCERTAIN']}};
 sh.getRange(`L6:L${rows.length+5}`).dataValidation={rule:{type:'list',values:['NO_REFERENCE_ACCESS']}};
 sh.getRange(`B5:M${rows.length+5}`).format.rowHeight=14;sh.getRange(`B5:M${rows.length+5}`).format.autofitRows();sh.freezePanes.freezeRows(5);sh.freezePanes.freezeColumns(2);
 inst.getRange('B5:C13').values=[['Mục','Hướng dẫn'],['Điều kiện trước khi nhận','Coordinator cần kiểm lịch sử tác giả và đã xem đáp án. Chỉ review độc lập khi đủ điều kiện và đã xác nhận trước review. Mẫu này chưa chứng minh đủ điều kiện.'],['DUPLICATE','Cùng thiết bị hoặc bộ phận và cùng đợt hỏng, dù khác cách diễn đạt/ngôn ngữ.'],['NON_DUPLICATE','Có đủ căn cứ là thiết bị/đợt hỏng khác. Ví dụ hai vòi riêng trong cùng phòng hoặc hỏng mới sau sửa thành công.'],['UNCERTAIN','Thiếu vị trí/thiết bị/mốc đợt hỏng. Không dùng nhãn âm thay cho chưa chắc chắn.'],['Cách điền','Điền Label, Reason, tên thật, Reviewed at theo ISO 8601 có múi giờ và NO_REFERENCE_ACCESS. Ô trống là missing. Giữ nguyên Pair ID và checksum.'],['Độc lập','Không xem reference, không trao đổi đáp án với reviewer khác. Chỉ trả workbook/CSV của chính mình qua kênh riêng.'],['Nguồn','Mô tả kịch bản, không chứng minh sự cố xảy ra thực. Không được tự nhận firsthand nếu chưa chứng kiến.'],['Nộp','Giữ nguyên bản đã nộp. Coordinator lưu bytes gốc, tính agreement/kappa trước adjudication và nhờ người thứ ba xử lý khi bất đồng.']];
 inst.getRange('B:B').format.columnWidth=30;inst.getRange('C:C').format.columnWidth=115;inst.getRange('B5:C5').format.fill='#F2F2F2';inst.getRange('B5:C13').format.autofitRows();
 wb.recalculate();await(await SpreadsheetFile.exportXlsx(wb)).save(output);await fs.rm(output+'.inspect.ndjson',{force:true});
 const reopened=await SpreadsheetFile.importXlsx(await FileBlob.load(output));if(reopened.worksheets.items.length!==2)throw new Error('Blind export sheet count mismatch');
 const preview=args.indexOf('--preview-dir');if(preview>=0){await fs.mkdir(args[preview+1],{recursive:true});for(const name of ['Pair_Review','Instructions']){const png=await wb.render({sheetName:name,range:name==='Instructions'?'B2:C9':'B2:E8',scale:1,format:'png'});await fs.writeFile(path.join(args[preview+1],name+'.png'),new Uint8Array(await png.arrayBuffer()));}}
 console.log(JSON.stringify({blind:true,pairs:rows.length,output,human_decisions:0}));process.exit(0);
}
const dataFlag=args.indexOf('--data');
const finalFlag=args.indexOf('--final-package');
const finalPackage=finalFlag>=0?path.resolve(args[finalFlag+1]):null;
const dataPath=finalPackage?path.join(finalPackage,'benchmark/dataset.json'):dataFlag>=0?args[dataFlag+1]:process.env.VASTFIX_EVAL_DATA;
if (!dataPath) throw new Error('Provide --data or VASTFIX_EVAL_DATA for the authorized private dataset.');
const data = JSON.parse(await fs.readFile(dataPath, 'utf8'));
const registry = JSON.parse(await fs.readFile(finalPackage?path.join(finalPackage,'benchmark/sources.json'):path.join(here, 'sources.json'), 'utf8'));
const refineFlag=args.indexOf('--refine-review');
if(refineFlag>=0){
 if(!finalPackage||!args[refineFlag+1])throw new Error('Refinement requires --final-package and an existing review workbook.');
 const context=JSON.parse(await fs.readFile(path.join(finalPackage,'review/project-context.json'),'utf8'));
 const quality=JSON.parse(await fs.readFile(path.join(finalPackage,'review/quality-inventory.json'),'utf8'));
 const wb=await SpreadsheetFile.importXlsx(await FileBlob.load(args[refineFlag+1]));
 const overview=wb.worksheets.getItem('Overview');
 const guidance=new Map([
  ['Timing and location','A21: giới hạn tầng 4–8 chỉ áp dụng khu học tập. Giữ nhà vệ sinh tầng 3 và mọi địa điểm khác trong đúng phạm vi xác nhận. Xác nhận kịch bản không phải bằng chứng sự cố thật.'],
  ['CP5 locations','Giữ A21/2H và địa điểm CP5 đã được xác nhận trong phạm vi dự án. A10 tầng 8, A30 tầng 1 là phạm vi thu thập được chấp nhận; vẫn thiếu phiếu gốc và bằng chứng sự cố.'],
  ['CP5 corrections','Điền Observation_Review và loại khu vực ở cột S. Change_Log liên kết quyết định gốc. Manager_Trials có thể nhập bằng --manager-workbook; giữ nguyên tệp đã nộp.']
 ]);
 for(const [index,row]of overview.getRange('B2:C64').values.entries())if(guidance.has(row[0])){
  overview.getRange(`C${index+2}`).values=[[guidance.get(row[0])]];
  overview.getRange(`B${index+2}:C${index+2}`).format.autofitRows();
 }
 const scope=context.technical_review.scope;
 const rows=[['CP5 technical validation','Kết quả kiểm tra kỹ thuật tách riêng quyết định con người'],
  ['CP4 clusters technically reviewed',scope.cluster_ids.length],['CP4 descriptions technically reviewed',scope.description_ids.length],['CP4 reference cases technically reviewed',scope.case_ids.length],
  ['Automated consistency checks',`${quality.technical_validation.clusters_checked} cụm / ${quality.technical_validation.descriptions_checked} mô tả / ${quality.technical_validation.reference_pairs_checked} cặp: PASS`],
  ['Technical review source','Người dùng cung cấp xác nhận hoàn tất kiểm tra kỹ thuật: ngữ nghĩa VI/EN, vị trí, thiết bị, loại và đợt hỏng. Không tự ghi danh tính, ngày review hoặc nhãn độc lập.'],
  ['Accepted project context','CP3-N06: A21 tầng 3, Restroom, Vòi phải không ra nước. Giữ nguyên nội dung và vị trí. Phạm vi xác nhận là thông tin/kịch bản dự án.'],
  ['Evidence distinction','TECHNICALLY_VALIDATED, HUMAN_REVIEWED, PROJECT_CONTEXT_ACCEPTED, INDEPENDENTLY_ANNOTATED và FIRSTHAND_WITNESSED là các trạng thái khác nhau.'],
  ['New human reference decisions','67 bản ghi và 19 cặp vẫn chờ quyết định con người có tên/ngày/lý do. Kiểm tra kỹ thuật không tự điền những quyết định này.'],
  ['Independent / physical evidence','0/45 cặp độc lập hợp lệ; thiếu 90 quyết định. 0 cụm được xác minh thực địa. Kappa và false-merge rate: N/A.']];
 overview.getRange('B66:C75').values=rows;
 overview.getRange('B66:C75').format={font:{name:'Helvetica Neue',size:10},wrapText:true,verticalAlignment:'center'};
 overview.getRange('B66:C66').format.fill='#F2F2F2';overview.getRange('B66:C66').format.font.bold=true;
 overview.getRange('C67:C69').format.horizontalAlignment='right';overview.getRange('B66:C75').format.autofitRows();
 overview.getRange('B62:B63').values=[['Observation reviews with required fields'],['Observation reviews missing required fields']];
 const reviewFields='Observation_Review!D6:D30,"<>",Observation_Review!M6:M30,"<>",Observation_Review!N6:N30,"<>",Observation_Review!O6:O30,"<>"';
 overview.getRange('C62').formulas=[[`=COUNTIFS(Observation_Review!K6:K30,"OK",${reviewFields})+COUNTIFS(Observation_Review!K6:K30,"UNCERTAIN",${reviewFields})+COUNTIFS(Observation_Review!K6:K30,"NEEDS_CORRECTION",${reviewFields},Observation_Review!L6:L30,"<>")`]];
 overview.getRange('C63').formulas=[['=COUNTA(Observation_Review!B6:B30)-C62']];
 overview.getRange('B76:C76').values=[['Review validation','Required-field counts do not certify identity or timestamps. Import validates assignment, timezone-aware dates and evidence before accepting decisions.']];
 overview.getRange('B76:C76').format={font:{name:'Helvetica Neue',size:10},wrapText:true,verticalAlignment:'center'};overview.getRange('B76:C76').format.autofitRows();
 for(const sheetName of ['Incident_Clusters']){
  const sheet=wb.worksheets.getItem(sheetName);
  for(const [index,row]of sheet.getRange('B6:Y30').values.entries()){
   if(row[0]==='CP3-N06'){
    sheet.getRange(`Q${index+6}`).values=[[String(row[15]||'')+' Project context accepted by leader as relayed by user: A21 floor-3 restroom. Physical occurrence remains unverified.']];
    sheet.getRange(`B${index+6}:Y${index+6}`).format.autofitRows();
   }
  }
 }
 const obs=wb.worksheets.getItem('Observation_Review');
 obs.getRange('S5:S30').copyFrom(obs.getRange('R5:R30'),'all');obs.getRange('S5').values=[['Loại khu vực, phục vụ kiểm tra phạm vi']];
 obs.getRange('S6:S30').values=Array.from({length:25},()=>[null]);obs.getRange('S:S').format.columnWidth=34;
 obs.getRange('S6:S30').dataValidation={rule:{type:'list',values:['ACADEMIC','RESTROOM','CORRIDOR','TECHNICAL','OTHER','UNKNOWN']}};
 const oldTable=obs.tables.items[0];const tableName=oldTable.name;oldTable.delete();const updated=obs.tables.add('B5:S30',true,tableName);updated.style='TableStyleLight1';updated.showFilterButton=true;
 obs.getRange('B2:S2').format.borders={bottom:{style:'thin',color:'#B4C7D5'}};obs.getRange('B5:S30').format.autofitRows();
 const location=wb.worksheets.getItem('Location_Coverage');
 for(const [index,row]of location.getRange('B6:H15').values.entries()){
  if(row[0]==='A21'&&String(row[1])==='3'){
   location.getRange(`F${index+6}`).values=[['Thông tin/kịch bản nhà vệ sinh tầng 3 được chấp nhận theo xác nhận của người dùng. Chưa xác minh xảy ra thực tế.']];
   location.getRange(`B${index+6}:H${index+6}`).format.autofitRows();
  }
 }
 const sources=wb.worksheets.getItem('Sources');
 sources.tables.items[0].rows.add(null,[[context.source_id,'PROJECT_CONTEXT','Xác nhận dự án và kết quả kiểm tra kỹ thuật do người dùng cung cấp',null,null,null,null,'CP3-N06; scope CP4 technical review',context.source_sha256,'Không có chữ ký, ngày review con người hay bằng chứng vật lý mới được suy diễn.']]);
 sources.getRange('B16:K16').format.font={name:'Helvetica Neue',size:10};sources.getRange('B16:K16').format.wrapText=true;sources.getRange('B16:K16').format.autofitRows();
 wb.recalculate();
 if(overview.getRange('C7').values[0][0]!==data.clusters.length||overview.getRange('C10').values[0][0]!==data.descriptions.length)throw new Error('Refined workbook counts differ');
 if(previewFlag>=0){const folder=path.resolve(args[previewFlag+1]);await fs.mkdir(folder,{recursive:true});for(const [name,range]of [['Overview','B66:C75'],['Observation_Review','N5:S9'],['Location_Coverage','B10:F15']]){const png=await wb.render({sheetName:name,range,format:'png',scale:1});await fs.writeFile(path.join(folder,name+'.png'),new Uint8Array(await png.arrayBuffer()));}}
 await(await SpreadsheetFile.exportXlsx(wb)).save(output);await fs.rm(output+'.inspect.ndjson',{force:true});
 console.log(JSON.stringify({output,mode:'REFINED_EXISTING_REVIEW',sheets:wb.worksheets.items.length,human_decisions_changed:0}));process.exit(0);
}
const reviewer=data.reference_review.reviewer, reviewDate=data.reference_review.review_date;
const reviewDateValue=new Date(reviewDate+'T00:00:00Z');
const byId = new Map(data.descriptions.map(d => [d.description_id, d]));
const byCluster = new Map(data.clusters.map(c => [c.cluster_id, c]));
const book = Workbook.create();
const names = ['Overview', 'Incident_Clusters', 'Descriptions', 'Hard_Negatives', 'Sources', 'Verification_Summary'];
if(finalPackage)names.push('Observation_Review','Location_Coverage','Change_Log','Missing_Information','Manager_Trials');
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
if(finalPackage)overviewRows.push(
 ['CP5 observation review','Mở Observation_Review trước. 25 ID VF-OBS được phân công nhưng chưa có phiếu gốc. Không chép kịch bản CP4 vào các phiếu này. Công Thành phụ trách 017–019 và hợp nhất toàn bộ.'],
 ['CP5 review states','PENDING: chưa rà. OK: nội dung đã đối chiếu. NEEDS_CORRECTION: ghi giá trị sửa và lý do. UNCERTAIN: chưa đủ căn cứ. Người rà thực tế và thời điểm phải do người thực hiện điền.'],
 ['CP5 evidence','HUMAN_REVIEWED xác nhận nội dung/hợp lý của kịch bản. FIRSTHAND_WITNESSED cần người trực tiếp chứng kiến và bằng chứng, ngày, thiết bị/vị trí thật. Mọi ô xác nhận mới đều để trống.'],
 ['CP5 locations','A21 khu học tầng 4–8 và 2H có kịch bản cũ. A10 tầng 8, A30 tầng 1 mới là phạm vi cần thu thập. Catalog seed chỉ minh họa, chưa xác minh phòng/thiết bị/tọa độ.'],
 ['CP5 corrections','Nhập nội dung và quyết định tại Observation_Review; Change_Log liên kết trực tiếp để tránh hai bản quyết định khác nhau. Lưu bản đã điền, giữ nguyên ID và tệp gốc.'],
 ['CP5 independent annotation','Chỉ gửi gói reviewer A/B sau khi xác nhận chưa xem đáp án và không là tác giả. Không gửi workbook đầy đủ hoặc ZIP coordinator. Còn thiếu 90 quyết định cho 45 cặp; kappa N/A.'],
 ['CP5 manager trials','Manager_Trials là mẫu trống. Ghi quyết định thực, quan hệ kỳ vọng, hai lý do, người thực hiện, thời điểm và bằng chứng. Fixture và screenshot không phải mẫu đo false-merge.'],
 ['CP5 timestamp','Mọi ngày sự cố trong benchmark là simulated_created_at. Không dùng làm ngày quan sát thật. Ngày review cũ chỉ thuộc review tham chiếu CP3.']
);
const ov=table('Overview',`VastFix ${finalPackage?'CP5':isCP4?'CP4':'CP3'} dataset review`,['Measure / guidance','Value / explanation'],overviewRows,[49,125]);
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
if(finalPackage){
 const observations=JSON.parse(await fs.readFile(path.join(finalPackage,'review/observations.json'),'utf8'));
 const observationRows=observations.map(r=>[r.observation_id,r.assigned_reviewer,r.original_value,r.building,r.floor,r.room,r.equipment_id,r.incident_at,r.evidence.join('\n'),r.status,r.proposed_correction,r.reason,r.actual_reviewer,r.decision_date,r.firsthand_confirmation===true?'YES_WITH_EVIDENCE':r.firsthand_confirmation===false?'NO':null,r.benchmark_cluster_id,r.mapping_evidence]);
 const observation=table('Observation_Review','25 phiếu quan sát chờ nội dung gốc',[
  'Observation ID','Người được phân công','Nội dung gốc, không sửa đè','Tòa nhà','Tầng','Phòng/khu vực','Thiết bị cụ thể','Thời điểm sự cố thật, kèm múi giờ','Nguồn và bằng chứng','Trạng thái rà','Nội dung đề xuất sửa','Lý do','Người thực sự rà','Thời điểm rà, kèm múi giờ','Trực tiếp chứng kiến?','Cluster ID nếu có đối chiếu','Bằng chứng đối chiếu hai tập'],
 observationRows,[24,25,75,13,10,30,45,30,65,27,75,60,25,30,28,28,65],['D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R']);
 choices(observation,['K'],['OK','NEEDS_CORRECTION','UNCERTAIN','PENDING']);choices(observation,['P'],['YES_WITH_EVIDENCE','NO','UNCERTAIN']);
 observation.getRange('K6:K30').conditionalFormats.add('containsText',{text:'PENDING',format:{fill:'#FFF2CC',font:{color:'#7F6000'}}});
 observation.getRange('K6:K30').conditionalFormats.add('containsText',{text:'NEEDS_CORRECTION',format:{fill:'#FCE4D6',font:{color:'#9C0006'}}});
 const change=table('Change_Log','Nhật ký quyết định liên kết từ phiếu gốc',[
 'Observation ID','Giá trị gốc','Đề xuất sửa','Lý do','Người thực sự rà','Trạng thái','Ngày quyết định'],observations.map(()=>Array(7).fill(null)),[24,75,75,65,25,27,30]);
 for(let i=0;i<observations.length;i++){
   const row=i+6;
   change.getRange(`B${row}:H${row}`).formulas=[['B','D','L','M','N','K','O'].map(c=>`=IF(Observation_Review!${c}${row}="","",Observation_Review!${c}${row})`)];
 }
 const coverage=[...['4','5','6','7','8'].map(f=>['A21',f,'Khu học',null,'Scenario only; chưa có inventory xác minh',null,null]),
 ['A21','3','Nhà vệ sinh cũ, không phải khu học',null,'Giữ CP3, không đổi vị trí',null,null],
 ...['3','4'].map(f=>['2H',f,'Kịch bản cũ',null,'Scenario only; chưa xác minh thiết bị/phòng',null,null]),
 ['A10','8','Phạm vi người dùng yêu cầu',null,'Chưa có phiếu hoặc catalog xác minh',null,null],
 ['A30','1','Phạm vi người dùng yêu cầu',null,'Chưa có phiếu hoặc catalog xác minh',null,null]];
 const loc=table('Location_Coverage','Phạm vi địa điểm và số cụm hiện có',[
 'Tòa nhà','Tầng','Phạm vi','Cụm kịch bản','Bằng chứng hiện có','Xác nhận vị trí thật','Người/ngày/nguồn xác nhận'],coverage,[18,12,50,18,73,35,70],['G','H']);
 for(let i=0;i<coverage.length;i++)loc.getRange(`E${i+6}`).formulas=[[`=COUNTIFS(Incident_Clusters!F6:F${iend},B${i+6},Incident_Clusters!G6:G${iend},C${i+6})`]];
 choices(loc,['G'],['VERIFIED_WITH_EVIDENCE','UNVERIFIED','UNCERTAIN']);
 const missing=[
 ['25 phiếu gốc VF-OBS',25,'Chưa tìm thấy nội dung gốc; chỉ có ghi chú Sơn về review 009–012','Cả nhóm','Nội dung gốc, nguồn, ngày, thiết bị, vị trí'],
 ['Review cụm/mô tả CP4 mới',67,'CP4_PENDING','Công Thành','Quyết định, lý do, tên và ngày review'],
 ['Review quan hệ CP4 mới',19,'Nhãn xây dựng chưa duyệt','Công Thành','Đối chiếu hai mô tả và đợt hỏng'],
 ['Quyết định độc lập cho 45 cặp',90,'Chưa có cặp nhãn hợp lệ','Hai người đủ điều kiện','Lịch sử tác giả/đã xem đáp án, attestation trước review, raw labels'],
 ['Tòa được xác minh thêm','n.a.','Chỉ 2 tòa có kịch bản, 0 cụm vật lý xác minh','Hải Anh/cả nhóm','A10 tầng 8, A30 tầng 1 và inventory bằng chứng'],
 ['Manager trials','n.a.','Không có bản ghi thử nghiệm người thật đủ điều kiện','Sơn/QA','Quyết định, expected outcome, lý do, người, ngày và bằng chứng'],
 ['Ảnh và quyền sử dụng','n.a.','Không có ảnh sự cố thật được cung cấp','Người đóng góp','Đồng ý sử dụng, ẩn mặt/tên/EXIF và xác nhận phạm vi chia sẻ'],
 ['Chốt catalog/commit/máy demo','n.a.','Catalog seed minh họa, latency máy đích chưa đo tại đây','Hải Anh/Thành Lê/Hoàng Anh','Danh mục active và prototype được duyệt, bản phát hành, kiểm máy đích']];
 table('Missing_Information','Đầu vào còn thiếu', ['Đầu vào','Số thiếu','Hiện trạng','Người cung cấp','Thông tin cần bổ sung'],missing,[43,16,80,35,100]);
 const trials=table('Manager_Trials','Mẫu ghi thử nghiệm quyết định gộp thực tế',[
 'Trial ID','Data kind','Source Issue','Target Issue','Quan hệ kỳ vọng','Lý do kỳ vọng','Quyết định quản lý','Lý do quyết định','Người quyết định','Thời điểm có múi giờ','Bằng chứng','Reverse lúc nào','Lý do reverse'],Array.from({length:5},()=>Array(13).fill(null)),[24,24,40,40,30,70,30,70,25,30,75,30,65],['B','C','D','E','F','G','H','I','J','K','L','M','N']);
 choices(trials,['C'],['HUMAN_TRIAL','SYNTHETIC_TEST']);choices(trials,['F'],['DUPLICATE','NON_DUPLICATE','UNCERTAIN']);choices(trials,['H'],['MERGE','KEEP_SEPARATE','DEFER']);
 const start=overviewRows.length+7;
 ov.getRange(`B${start}:C${start+3}`).values=[['Observation forms with original content',null],['Completed observation reviews',null],['Observation forms pending review',null],['Firsthand confirmations entered',null]];
 ov.getRange(`C${start}`).formulas=[['=COUNTA(Observation_Review!D6:D30)']];
 ov.getRange(`C${start+1}`).formulas=[['=COUNTIFS(Observation_Review!K6:K30,"OK")+COUNTIFS(Observation_Review!K6:K30,"NEEDS_CORRECTION")+COUNTIFS(Observation_Review!K6:K30,"UNCERTAIN")']];
 ov.getRange(`C${start+2}`).formulas=[['=COUNTIFS(Observation_Review!K6:K30,"PENDING")']];
 ov.getRange(`C${start+3}`).formulas=[['=COUNTIFS(Observation_Review!P6:P30,"YES_WITH_EVIDENCE")']];
 ov.getRange(`B${start}:C${start+3}`).format.font={name:'Helvetica Neue',size:10};ov.getRange(`B${start}:C${start+3}`).format.rowHeight=14;
 // Exercise a real editable decision while preserving an independent dataset count.
 observation.getRange('K6').values=[['OK']];book.recalculate();
 if(ov.getRange(`C${start+1}`).values[0][0]!==1||ov.getRange(cell('All descriptions')).values[0][0]!==data.descriptions.length)throw new Error('CP5 observation progress formula failed');
 observation.getRange('K6').values=[['PENDING']];book.recalculate();
 if(ov.getRange(`C${start+1}`).values[0][0]!==0||change.getRange('G6').values[0][0]!=='PENDING')throw new Error('Restored review formulas failed');
}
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
if(reopened.worksheets.items.length!==names.length)throw new Error('Saved sheet count mismatch');
console.log(JSON.stringify({output,sheets:names,clusters:data.clusters.length,descriptions:data.descriptions.length,cases:data.reference_pairs.length,reviewedRecords:previousRecords,pendingRecords:verificationRows.length-previousRecords,formulaErrors:errors.ndjson,ranges},null,2));
