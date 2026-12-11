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

const incidentRows=data.clusters.map(c=>[
 c.cluster_id,c.title_vi,c.title_en,c.category_code,c.building,c.floor,c.area,c.object_vi,
 data.descriptions.find(d=>d.cluster_id===c.cluster_id&&d.style==='detailed').text,c.failure_vi,
 `${c.episode_note}\nSIMULATED start: ${c.simulated_start}`,c.simulated_repaired_at ? `SIMULATED repaired/closed: ${c.simulated_repaired_at}`:'SIMULATED unresolved',
 c.source_type,c.source_ids.join(', '),c.human_status,'Occurrence unverified. A21 learning floors 4–8 confirmed by Công Thành; incident equipment and event times remain scenario metadata.',c.human_status,c.occurrence_status,null,null,reviewer,reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION']);
const inc=table('Incident_Clusters','Cụm sự cố để rà soát',[
 'Cluster ID','Incident title (Vietnamese)','Incident title (English)','Category code','Building','Floor','Area','Specific object or equipment',
 'Detailed incident description (Vietnamese)','Underlying failure or problem','Failure episode information','Simulated repair status',
 'Source type','Source reference','Current verification status','Evidence and limitations','Human plausibility review decision','Actual occurrence verification decision','Reviewer comments','Required corrections','Reference reviewer','Review date','Independent annotation status'],
 incidentRows,[22,44,57,18,12,10,28,44,70,55,76,42,16,57,34,70,35,35,55,55,24,16,42],['R','S','T','U']);
choices(inc,['R'],plausibility);choices(inc,['S'],occurrence);

const descriptionRows=data.descriptions.map(d=>[d.description_id,d.cluster_id,d.language,d.text,d.category_code,d.building,d.floor,d.area,d.object_detail,d.source_type,d.cluster_id?`REFERENCE: ${d.cluster_id}`:'UNCERTAIN_UNASSIGNED',d.human_status,d.human_status,null,null,reviewer,reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION']);
const des=table('Descriptions','Toàn bộ mô tả tiếng Việt và tiếng Anh',[
 'Description ID','Associated cluster ID','Language','Full original report description','Category code','Building','Floor','Area','Object or equipment','Current source type','Reference label','Current verification status','Human review decision','Reviewer comments','Suggested correction','Reference reviewer','Review date','Independent annotation status'],
 descriptionRows,[43,22,12,86,18,12,13,28,48,18,38,35,35,60,60,24,16,42],['N','O','P']);
choices(des,['N'],plausibility);
for(let i=0;i<data.descriptions.length;i++) des.getRange(`D${i+6}`).format.font={color:data.descriptions[i].language==='vi'?'#233B50':'#176B47'};

const hardRows=data.reference_pairs.map(p=>{
 const a=byId.get(p.left),b=byId.get(p.right);
 return [p.case_id,a.description_id,b.description_id,a.text,b.text,`${a.building} / ${a.floor} / ${a.area}`,`${b.building} / ${b.floor} / ${b.area}`,p.label,p.reason,p.focus,'HUMAN_REVIEWED_REFERENCE','ACCEPT_REFERENCE',null,reviewer,reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION'];
});
const hard=table('Hard_Negatives','Cặp khó và đối chiếu đa ngôn ngữ',[
 'Case ID','First description ID','Second description ID','First description','Second description','First location','Second location','Expected reference relationship','Reference explanation','Case focus','Current verification status','Human review decision','Reviewer comments','Reference reviewer','Review date','Independent annotation status'],
 hardRows,[18,43,43,80,80,46,46,30,76,39,34,35,60,24,16,42],['M','N']);
choices(hard,['M'],['PENDING','ACCEPT_REFERENCE','NEEDS_CORRECTION','REJECT','UNCERTAIN']);

const sourceRows=registry.sources.map(s=>[s.source_id,s.source_type,s.scope||s.source_type,s.branch||'',s.commit||'',s.path||'',s.url||'',data.clusters.filter(c=>c.source_ids.includes(s.source_id)).map(c=>c.cluster_id).join(', '),s.confirmed_by?`${s.confirmed_by}, ${s.confirmed_on}`:(s.sha256||'Context only'),'Source context does not establish physical incident occurrence.']);
const src=table('Sources','Nguồn và giới hạn bằng chứng',[
 'Source ID','Source type','Source description','Repository branch','Commit','Repository file path','External URL','Associated cluster IDs','Supporting evidence','Provenance limitations'],
 sourceRows,[29,29,95,46,47,85,65,85,68,85]);

const verificationRows=[...data.clusters.map(c=>[c.cluster_id,'CLUSTER',c.source_type,c.human_status,c.human_status,c.occurrence_status,null,null,null,c.human_status,reviewer,reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION']),
 ...data.descriptions.map(d=>[d.description_id,'DESCRIPTION',d.source_type,d.human_status,d.human_status,d.occurrence_status,null,null,null,d.human_status,reviewer,reviewDateValue,'PENDING_INDEPENDENT_ANNOTATION'])];
const ver=table('Verification_Summary','Quyết định xác minh theo ID',[
 'Item ID','Item type','Current source type','Current verification status','Human plausibility review decision','Actual occurrence verification decision','Evidence/source confirmation','Reviewer comments','Correction required','Final decision','Reference reviewer','Review date','Independent annotation status'],
 verificationRows,[43,20,20,36,38,38,70,70,70,38,24,16,42],['F','G','H','I','J','K']);
choices(ver,['F'],plausibility);choices(ver,['G'],occurrence);choices(ver,['K'],[...plausibility,'VERIFIED_OBSERVATION']);
ver.getRange(`F6:K${ranges.Verification_Summary.endRow}`).conditionalFormats.add('containsText',{text:'NEEDS_CORRECTION',format:{fill:'#FCE4D6',font:{color:'#9C0006'}}});

const overviewRows=[
 ['Dataset version',data.dataset_version],
 ['Incident clusters',null],['Descriptions linked to incident clusters',null],['Ambiguous unassigned descriptions',null],['All descriptions',null],
 ['Vietnamese descriptions',null],['English descriptions',null],['Source type','All constructed records are SCENARIO. No verified physical incidents.'],
 ['Human review status','Công Thành đã chấp nhận reference review của 16 cụm, 100 mô tả và 26 cặp, với các hiệu chỉnh đã áp dụng. Double annotation vẫn chờ.'],
 ['Reference relationship cases',data.reference_pairs.length],['Hard negatives and uncertain cases',data.reference_pairs.filter(p=>p.label!=='DUPLICATE').length],
 ['Manual review decisions entered',null],['Occurrence verification entries',null],
 ['Privacy and review purpose','Private complete reference export. Do not distribute as a blind review package or a dev-only tuning dataset.'],
 ['DUPLICATE','Same physical equipment and the same failure episode. VI/EN wording can differ.'],
 ['NON_DUPLICATE','Different equipment or a new failure after a simulated repair. Similar wording/category alone does not establish identity.'],
 ['UNCERTAIN','Insufficient equipment, location or episode information. Do not replace uncertainty with a negative label.'],
 ['How to review','Xem vị trí và mô tả đã sửa. Quyết định reference review hiện tại đã ghi trong Verification_Summary. Nếu cần sửa tiếp, dùng ID và ghi nội dung cụ thể vào Correction required.'],
 ['Scenario plausibility','ACCEPT_AS_REALISTIC_SCENARIO confirms plausibility. Original SCENARIO provenance stays unchanged.'],
 ['Actual occurrence','Use VERIFIED_OBSERVATION only with actual observation or documentary evidence and an evidence reference.'],
 ['Corrections','In Verification_Summary put exact replacement description text in Correction required and explain it in Reviewer comments. Cluster/episode changes need coordinator review.'],
 ['Timing and location','Khu học tập A21 ở tầng 4–8 theo xác nhận của Công Thành. Nhà vệ sinh A21 tầng 3 giữ nguyên. Các vị trí 2H giữ nguyên. Ngày hỏng/sửa và occurrence chưa được xác minh.'],
 ['Independent reviewers','A21: Dương và Sơn, adjudicator Hoàng Anh. 2H: Chúc và Hoàng Anh, adjudicator Dương. Tất cả annotation độc lập còn chờ; không có kappa người.'],
 ...data.categories.map(c=>[`Cluster category: ${c.code}`,null]),
 ...['A21','2H'].map(b=>[`Cluster building: ${b}`,null]),
 ['Cluster source: SCENARIO',null],['Occurrence records: UNVERIFIED',null],
 ['Reference reviewer',reviewer],['Reference review date',reviewDateValue],['Reference review outcome','ACCEPTED_WITH_CORRECTIONS'],
 ['Privacy','Bản review riêng có đáp án tham chiếu. Không gửi cho independent reviewers trước khi họ hoàn tất nhãn, hoặc làm tuning input.'],
 ['Accepted scenario decisions',null],['Items needing correction',null],
 ...['4','5','6','7','8'].map(f=>[`A21 learning-area clusters: floor ${f}`,null]),
 ['A21 non-learning restroom clusters: floor 3',null]
];
const ov=table('Overview','VastFix CP3 dataset review', ['Measure / guidance','Value / explanation'], overviewRows,[49,125]);
ov.getRange(`C6:C${ranges.Overview.endRow}`).format.horizontalAlignment='right';
for(let i=0;i<overviewRows.length;i++) if(typeof overviewRows[i][1]==='string')ov.getRange(`C${6+i}`).format.horizontalAlignment='left';
const formulas={7:`=COUNTA(Incident_Clusters!B6:B21)`,8:`=COUNTIFS(Descriptions!C6:C105,"<>")`,9:`=COUNTBLANK(Descriptions!C6:C105)`,10:`=COUNTA(Descriptions!B6:B105)`,11:`=COUNTIFS(Descriptions!D6:D105,"vi")`,12:`=COUNTIFS(Descriptions!D6:D105,"en")`,17:`=COUNTA(Verification_Summary!F6:F121)`,18:`=COUNTIFS(Verification_Summary!G6:G121,"VERIFIED_OBSERVATION")`};
for(const [row,formula]of Object.entries(formulas))ov.getRange(`C${row}`).formulas=[[formula]];
data.categories.forEach((c,i)=>ov.getRange(`C${29+i}`).formulas=[[`=COUNTIFS(Incident_Clusters!E6:E21,"${c.code}")`]]);
['A21','2H'].forEach((b,i)=>ov.getRange(`C${33+i}`).formulas=[[`=COUNTIFS(Incident_Clusters!F6:F21,"${b}")`]]);
ov.getRange('C35').formulas=[['=COUNTIFS(Incident_Clusters!N6:N21,"SCENARIO")']];
ov.getRange('C36').formulas=[['=COUNTIFS(Verification_Summary!G6:G121,"UNVERIFIED")']];
for (const [name,range] of [['Incident_Clusters','W6:W21'],['Descriptions','R6:R105'],['Hard_Negatives','P6:P31'],['Verification_Summary','M6:M121'],['Overview','C38']])book.worksheets.getItem(name).getRange(range).setNumberFormat('yyyy-mm-dd');
const overviewCell=label=>`C${6+overviewRows.findIndex(r=>r[0]===label)}`;
ov.getRange(overviewCell('Accepted scenario decisions')).formulas=[['=COUNTIFS(Verification_Summary!F6:F121,"ACCEPT_AS_REALISTIC_SCENARIO")']];
ov.getRange(overviewCell('Items needing correction')).formulas=[['=COUNTIFS(Verification_Summary!F6:F121,"NEEDS_CORRECTION")']];
for(const f of ['4','5','6','7','8']) ov.getRange(overviewCell(`A21 learning-area clusters: floor ${f}`)).formulas=[[`=COUNTIFS(Incident_Clusters!F6:F21,"A21",Incident_Clusters!G6:G21,"${f}")`]];
ov.getRange(overviewCell('A21 non-learning restroom clusters: floor 3')).formulas=[['=COUNTIFS(Incident_Clusters!F6:F21,"A21",Incident_Clusters!G6:G21,"3")']];

// Exercise the review summary in memory, then restore actual completed decisions.
ver.getRange('F6').values=[['NEEDS_CORRECTION']];book.recalculate();
if(ov.getRange(overviewCell('Items needing correction')).values[0][0]!==1 || ov.getRange(overviewCell('Accepted scenario decisions')).values[0][0]!==115)throw new Error('Review summary does not recalculate.');
ver.getRange('F6').values=[['ACCEPT_AS_REALISTIC_SCENARIO']];

book.recalculate();
const overview=ov.getRange('B6:C36').values;
if(ov.getRange('C7').values[0][0]!==16 || ov.getRange('C10').values[0][0]!==100)throw new Error('Review export count mismatch.');
const previews=args.includes('--preview-dir')?path.resolve(args[args.indexOf('--preview-dir')+1]):null;
if(previews){
 await fs.mkdir(previews,{recursive:true});
 for(const name of names){const r= name==='Overview'?'B2:C26':name==='Sources'?'B2:E14':name==='Verification_Summary'?'B2:G10':name==='Incident_Clusters'?'B2:K10':name==='Descriptions'?'B2:H12':'B2:F12';
 const png=await book.render({sheetName:name,range:r,scale:1,format:'png'});await fs.writeFile(path.join(previews,name+'.png'),new Uint8Array(await png.arrayBuffer()));}
 for(const [sheetName,range,label] of [['Sources','F5:H14','Sources_Details'],['Verification_Summary','L5:N12','Review_Metadata'],['Overview','B35:C48','Review_Summary']]){
 const png=await book.render({sheetName,range,scale:1,format:'png'});await fs.writeFile(path.join(previews,label+'.png'),new Uint8Array(await png.arrayBuffer()));}
}
const xlsx=await SpreadsheetFile.exportXlsx(book);
await xlsx.save(output);
// Export diagnostics are authoring support, not a second review deliverable.
await fs.rm(output + '.inspect.ndjson', {force:true});
const reopened=await SpreadsheetFile.importXlsx(await FileBlob.load(output));
if(reopened.worksheets.items.length!==6)throw new Error('Saved workbook sheet count mismatch.');
console.log(JSON.stringify({output,sheets:names,clusters:data.clusters.length,descriptions:data.descriptions.length,cases:data.reference_pairs.length,overview},null,2));
