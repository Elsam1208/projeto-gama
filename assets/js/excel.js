/* XLSX OOXML sem dependências externas. Strings são inlineStr, nunca fórmulas. */
(function(){
  "use strict";
  const encoder=new TextEncoder();
  const xml=s=>String(s??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&apos;"}[c]));
  const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  const crc32=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  function zip(files){
    let offset=0;const local=[],central=[];
    for(const [name,content] of Object.entries(files)){
      const n=encoder.encode(name),data=encoder.encode(content),crc=crc32(data);
      const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);
      v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);h.set(n,30);
      const ch=new Uint8Array(46+n.length),cv=new DataView(ch.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);ch.set(n,46);
      local.push(h,data);central.push(ch);offset+=h.length+data.length;
    }
    const size=central.reduce((s,a)=>s+a.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
    ev.setUint32(0,0x06054b50,true);ev.setUint16(8,central.length,true);ev.setUint16(10,central.length,true);ev.setUint32(12,size,true);ev.setUint32(16,offset,true);
    return new Blob([...local,...central,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  function letter(n){let s="";for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
  function worksheet(rows,widths){
    const cols=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("");
    const cells=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>{
      const ref=letter(j)+(i+1),style=i===0?1:typeof value==="number"?2:0;
      return typeof value==="number"&&Number.isFinite(value)?'<c r="'+ref+'" s="'+style+'"><v>'+value+'</v></c>':'<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
    }).join("")+'</row>').join("");
    return decl+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+cells+'</sheetData></worksheet>';
  }
  function make(sheets){
    const type='http://schemas.openxmlformats.org/package/2006/content-types',pack='http://schemas.openxmlformats.org/package/2006/relationships',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const files={
      "[Content_Types].xml":decl+'<Types xmlns="'+type+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>',
      "_rels/.rels":decl+'<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      "xl/workbook.xml":decl+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>',
      "xl/_rels/workbook.xml.rels":decl+'<Relationships xmlns="'+pack+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
      "xl/styles.xml":decl+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5544CF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    };
    sheets.forEach((s,i)=>files["xl/worksheets/sheet"+(i+1)+".xml"]=worksheet(s.rows,s.widths));
    return zip(files);
  }
  function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
  function exportData(rows,plans,name,allRecords=rows){
    const C=window.Core;
    const data=[["Data de referência","Descrição","Categoria","Tipo","Valor (R$)","Status","Responsável","Parcela","Observações"],...rows.slice().sort((a,b)=>a.due_date.localeCompare(b.due_date)).map(r=>[C.dateFmt(r.due_date),r.description,r.category,C.typeLabel(r.type),r.amount_cents/100,C.statusLabel(r.status),r.person||"",r.installment_number?r.installment_number+"/"+r.installment_count:"",r.notes||""])];
    const t=C.totals(rows), keys=[...new Set(rows.map(r=>r.due_date.slice(0,7)))].sort();
    const summary=[["Período","Receitas","Despesas","Reservas","Saldo previsto","Recebido","Pago + aportado","Saldo confirmado"],...keys.map(k=>{const x=C.totals(rows.filter(r=>r.due_date.startsWith(k)));return [k,x.income/100,x.expense/100,x.reserve/100,x.balance/100,x.actualIncome/100,(x.actualExpense+x.actualReserve)/100,x.actualBalance/100];}),["TOTAL",t.income/100,t.expense/100,t.reserve/100,t.balance/100,t.actualIncome/100,(t.actualExpense+t.actualReserve)/100,t.actualBalance/100]];
    const cats=[["Categoria","Saídas (R$)"],...C.aggregate(rows).map(([k,v])=>[k,v/100])];
    const installments=[["Compromisso","Parcelas totais","Pagas antes","Pagas total","Restantes","Parcela nominal (R$)","Saldo em aberto (R$)","Próxima parcela","Entrada (R$)","Status da entrada"],...plans.map(p=>{
      const list=allRecords.filter(r=>r.plan_id===p.id), parcels=list.filter(r=>r.installment_number), paid=p.paid_before+parcels.filter(r=>r.status==="done").length;
      const next=parcels.filter(r=>r.status!=="done").sort((a,b)=>a.due_date.localeCompare(b.due_date))[0],entry=list.find(r=>!r.installment_number);
      const open=list.filter(r=>r.status!=="done").reduce((n,r)=>n+r.amount_cents,0);
      return [p.description,p.total_installments,p.paid_before,paid,p.total_installments-paid,p.installment_cents/100,open/100,C.dateFmt(next?.due_date),entry?entry.amount_cents/100:"",entry?C.statusLabel(entry.status):""];
    })];
    download(make([{name:"Lançamentos",rows:data,widths:[20,38,24,20,16,20,22,13,50]},{name:"Resumo",rows:summary,widths:[16,17,17,17,17,17,20,18]},{name:"Categorias",rows:cats,widths:[30,20]},{name:"Planos",rows:installments,widths:[38,20,18,18,18,24,24,20,18,22]}]),name+".xlsx");
  }
  window.Excel={make,download,exportData};
})();
