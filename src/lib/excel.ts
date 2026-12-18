import {strToU8,zipSync} from 'fflate'
const xml=(value:string)=>Array.from(value).filter(char=>char >= ' ' || ['\t','\r','\n'].includes(char)).join('')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function exportWorkbook(rows:(string|number)[][]){
  const ns='http://schemas.openxmlformats.org'
  const rel=ns+'/package/2006/relationships'
  const office=ns+'/officeDocument/2006/relationships'
  const sheet=ns+'/spreadsheetml/2006/main'
  const cells=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>typeof value==='number'?'<c r="'+String.fromCharCode(65+j)+(i+1)+'"><v>'+value+'</v></c>':
    '<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>').join('')+'</row>').join('')
  const files={
    '[Content_Types].xml':'<Types xmlns="'+ns+'/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+sheet+'" xmlns:r="'+office+'"><sheets><sheet name="Orleu" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+sheet+'"><sheetData>'+cells+'</sheetData></worksheet>',
  }
  const zip=zipSync(Object.fromEntries(Object.entries(files).map(([name,body])=>[name,strToU8(body)])))
  const url=URL.createObjectURL(new Blob([new Uint8Array(zip)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const link=document.createElement('a')
  link.href=url
  link.download='orleu-report.xlsx'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
