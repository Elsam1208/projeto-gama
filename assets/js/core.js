(function(){
  "use strict";
  const months=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const categories=["Salário","Renda extra","Outras receitas","Moradia","Alimentação","Mercado","Água e energia","Internet e telefonia","Transporte","Financiamentos","Seguros","Saúde","Educação","Dízimos e ofertas","Cartão de crédito","Impostos e taxas","Lazer","Compras","Despesas pessoais","Empresa","Reserva de emergência","Investimentos","Outros"];
  const money=c=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(c||0)/100);
  const dateLocal=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  function addMonths(date,offset){
    const [y,m,d]=date.split("-").map(Number);
    const first=new Date(y,m-1+offset,1,12);
    const last=new Date(first.getFullYear(),first.getMonth()+1,0,12).getDate();
    return dateLocal(new Date(first.getFullYear(),first.getMonth(),Math.min(d,last),12));
  }
  function parseMoney(value){
    let s=String(value).trim().replace(/R\$|\s/g,"");
    if(s.includes(",")) s=s.replace(/\./g,"").replace(",",".");
    if(!/^\d+(\.\d{1,2})?$/.test(s)) throw Error("Informe um valor monetário válido (ex.: 1.250,90).");
    const n=Math.round(Number(s)*100);
    if(!Number.isSafeInteger(n)||n<0||n>100000000000) throw Error("Valor fora do limite permitido.");
    return n;
  }
  function uid(){
    if(crypto.randomUUID) return crypto.randomUUID();
    const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
    const x=Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
    return x.slice(0,8)+"-"+x.slice(8,12)+"-"+x.slice(12,16)+"-"+x.slice(16,20)+"-"+x.slice(20);
  }
  const monthKey=(year,month)=>year+"-"+String(month+1).padStart(2,"0");
  const dateFmt=d=>d?d.split("-").reverse().join("/"):"—";
  const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
  const typeLabel=t=>({income:"Receita",expense:"Despesa",reserve:"Aporte / reserva"}[t]||t);
  const statusLabel=s=>({done:"Confirmado",pending:"Pendente",unknown:"Não informado"}[s]||s);
  const sum=(rows,type,status)=>rows.filter(r=>(!type||r.type===type)&&(!status||r.status===status)).reduce((n,r)=>n+Number(r.amount_cents),0);
  function totals(rows){
    const income=sum(rows,"income"),expense=sum(rows,"expense"),reserve=sum(rows,"reserve");
    const actualIncome=sum(rows,"income","done"),actualExpense=sum(rows,"expense","done"),actualReserve=sum(rows,"reserve","done");
    const pending=rows.filter(r=>r.type!=="income"&&r.status==="pending").reduce((n,r)=>n+r.amount_cents,0);
    return {income,expense,reserve,out:expense+reserve,balance:income-expense-reserve,actualIncome,actualExpense,actualReserve,actualBalance:actualIncome-actualExpense-actualReserve,pending};
  }
  function buildEntries(base,mode,count){
    if(mode==="single") return [{...base,id:uid()}];
    if(!Number.isInteger(count)||count<2||count>120) throw Error("Informe de 2 a 120 parcelas ou meses.");
    if(mode==="installment"&&base.amount_cents<count) throw Error("O valor total é insuficiente para a quantidade de parcelas.");
    const group=uid(), each=Math.floor(base.amount_cents/count), remainder=base.amount_cents%count;
    return Array.from({length:count},(_,i)=>({...base,id:uid(),group_id:group,group_kind:mode,installment_number:i+1,installment_count:count,due_date:addMonths(base.due_date,i),amount_cents:mode==="installment"?each+(i<remainder?1:0):base.amount_cents,status:i===0?base.status:"pending"}));
  }
  function buildPlan(plan,entry){
    const {total_installments:total,paid_before:paid,installment_cents:amount,next_due_date:next}=plan;
    if(!Number.isInteger(total)||!Number.isInteger(paid)||total<1||total>600||paid<0||paid>total||amount<=0) throw Error("Confira a quantidade total, as parcelas pagas e o valor.");
    const base={description:plan.description,category:plan.category,person:plan.person||"",type:"expense",notes:"",status:"pending",plan_id:plan.id,group_id:plan.id,group_kind:"long_plan",installment_count:total};
    const entries=Array.from({length:total-paid},(_,i)=>({...base,id:uid(),installment_number:paid+i+1,amount_cents:amount,due_date:addMonths(next,i)}));
    if(entry&&entry.amount_cents>0) entries.unshift({...base,id:uid(),description:plan.description+" — Entrada",amount_cents:entry.amount_cents,due_date:entry.due_date,status:entry.status,installment_number:null,installment_count:null});
    return entries;
  }
  function aggregate(rows){
    const map=new Map();
    rows.filter(r=>r.type!=="income").forEach(r=>map.set(r.category,(map.get(r.category)||0)+Number(r.amount_cents)));
    return [...map.entries()].sort((a,b)=>b[1]-a[1]);
  }
  function parseCSV(text){
    const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(l=>l.trim());
    if(!lines.length) throw Error("Arquivo CSV vazio.");
    function split(line){const a=[];let v="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++;}else q=!q;}else if(c===";"&&!q){a.push(v);v="";}else v+=c;}if(q)throw Error("Aspas não fechadas no CSV.");a.push(v);return a;}
    const head=split(lines.shift()).map(x=>x.trim().toLowerCase());
    const required=["mes","descricao","categoria","tipo","valor"];
    if(!required.every(k=>head.includes(k))) throw Error("CSV deve conter mes;descricao;categoria;tipo;valor.");
    return lines.map((line,i)=>{const cols=split(line);if(cols.length!==head.length)throw Error("CSV inválido na linha "+(i+2));return Object.fromEntries(head.map((h,j)=>[h,cols[j].trim()]));});
  }
  function historicRows(text,year){
    if(!Number.isInteger(year)||year<2000||year>2100)throw Error("Informe um ano válido.");
    const seen=new Set();
    return parseCSV(text).map((r,i)=>{
      const m=Number(r.mes),type=({receita:"income",despesa:"expense",reserva:"reserve"})[r.tipo.toLowerCase()];
      if(!Number.isInteger(m)||m<1||m>12||!type||!r.descricao||!r.categoria)throw Error("Confira mês, descrição, categoria e tipo na linha "+(i+2));
      const amount=parseMoney(r.valor);if(!amount||r.descricao.length>120||r.categoria.length>60)throw Error("Valor ou texto inválido na linha "+(i+2));
      const date=year+"-"+String(m).padStart(2,"0")+"-01";
      const key=[date,r.descricao,r.categoria,type,amount].join("|");
      if(seen.has(key)) throw Error("Há uma linha repetida no CSV: "+r.descricao+" / "+m);seen.add(key);
      return {id:uid(),description:r.descricao,category:r.categoria,type,amount_cents:amount,due_date:date,status:"unknown",person:"",notes:"Importado do controle mensal; dia e status não informados.",import_key:key};
    });
  }
  window.Core={months,categories,money,dateLocal,addMonths,parseMoney,uid,monthKey,dateFmt,escape,typeLabel,statusLabel,sum,totals,buildEntries,buildPlan,aggregate,historicRows};
})();
