(function(){
  "use strict";
  const C=window.Core, cfg=window.FINANCE_CONFIG;
  const configured=/^https:\/\/[^/]+/.test(cfg.supabaseUrl)&&cfg.supabaseKey.length>20;
  const base=cfg.supabaseUrl.replace(/\/$/,"");
  const sessKey="family-finances-session-v1", demoKey="family-finances-demo-v1";
  let session=null, house=null, demo=false, refreshing=null;
  function safeStorage(key){try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}}
  function setSession(s){session=s;if(s)localStorage.setItem(sessKey,JSON.stringify(s));else localStorage.removeItem(sessKey);}
  async function request(path,{method="GET",body,token,headers={}}={}){
    const response=await fetch(base+path,{method,headers:{apikey:cfg.supabaseKey,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const t=await response.text();let data=null;if(t){try{data=JSON.parse(t);}catch{data=t;}}
    if(!response.ok){const err=Error((data&&typeof data==="object"&&(data.msg||data.message||data.error_description||data.error))||("Falha do servidor ("+response.status+")."));err.status=response.status;throw err;}
    return data;
  }
  function saveAuth(data){if(!data.access_token||!data.refresh_token)throw Error("Sessão inválida.");setSession({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600),user:data.user});}
  async function ensure(force=false){
    if(!session)throw Error("Sessão encerrada. Entre novamente.");
    if(!force&&session.expires_at>Math.floor(Date.now()/1000)+45)return;
    if(!refreshing)refreshing=(async()=>{try{saveAuth(await request("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:session.refresh_token}}));}catch(e){if(e.status===400||e.status===401)setSession(null);throw e;}finally{refreshing=null;}})();
    await refreshing;
  }
  async function rest(path,options={}){
    await ensure();
    try{return await request("/rest/v1"+path,{...options,token:session.access_token});}
    catch(e){if(e.status!==401)throw e;await ensure(true);return request("/rest/v1"+path,{...options,token:session.access_token});}
  }
  async function authorize(){const rows=await rest("/household_members?select=household_id,user_id&limit=2");if(rows.length!==1){setSession(null);throw Error("Esta conta não está autorizada em uma família. Confira o cadastro no Supabase.");}house=rows[0].household_id;return session.user?.email||"Conta autorizada";}
  function sample(){
    const now=new Date(), y=now.getFullYear(),m=now.getMonth();
    const date=(mm,day)=>C.addMonths(C.monthKey(y,m)+"-"+String(day).padStart(2,"0"),mm);
    const records=[];
    for(let offset=-5;offset<=0;offset++){
      const base=[["income","Recebimento mensal","Salário",620000+offset*5000,5],["expense","Compras do mês","Mercado",74500+offset*2100,10],["expense","Energia e água","Água e energia",24500,12],["expense","Internet","Internet e telefonia",11990,15],["expense","Contribuição","Dízimos e ofertas",48000,8],["reserve","Fundo de emergência","Reserva de emergência",30000,25],["expense","Mensalidade","Educação",39900,20]];
      base.forEach(([type,description,category,amount_cents,day],i)=>records.push({id:C.uid(),type,description,category,amount_cents,due_date:date(offset,day),status:offset<0||i<4?"done":"pending",person:"",notes:"Exemplo fictício"}));
    }
    const plan={id:C.uid(),description:"Financiamento de exemplo",category:"Transporte",person:"",total_installments:48,paid_before:26,installment_cents:95000,next_due_date:date(0,20)};
    records.push(...C.buildPlan(plan,null));
    return {records,plans:[plan]};
  }
  function loadDemo(){let d=safeStorage(demoKey);if(!d||!Array.isArray(d.records)||!Array.isArray(d.plans)){d=sample();localStorage.setItem(demoKey,JSON.stringify(d));}return d;}
  function writeDemo(d){localStorage.setItem(demoKey,JSON.stringify(d));}
  async function startDemo(){demo=true;house=null;loadDemo();return "Demonstração";}
  async function login(email,password){if(!configured)throw Error("Configure o banco de dados antes de entrar.");demo=false;saveAuth(await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}}));return authorize();}
  async function restore(){if(!configured)return null;const s=safeStorage(sessKey);if(!s)return null;session=s;demo=false;try{await ensure();return await authorize();}catch(e){setSession(null);throw e;}}
  async function logout(){if(!demo&&session){try{await request("/auth/v1/logout?scope=local",{method:"POST",token:session.access_token});}catch{}setSession(null);}demo=false;house=null;}
  async function all(table){
    const list=[];for(let offset=0;;offset+=500){const page=await rest("/"+table+"?select=*&household_id=eq."+encodeURIComponent(house)+"&order=id.asc&limit=500&offset="+offset);list.push(...page);if(page.length<500)break;}return list;
  }
  async function get(){if(demo)return loadDemo();const [records,plans]=await Promise.all([all("finance_entries"),all("finance_plans")]);return {records,plans};}
  async function insert(rows,{importing=false}={}){
    if(!rows.length)return 0;
    if(demo){const d=loadDemo();let count=0;for(const r of rows){if(importing&&d.records.some(x=>x.import_key===r.import_key))continue;d.records.push(r);count++;}writeDemo(d);return count;}
    const payload=rows.map(r=>({...r,household_id:house}));
    const result=await rest("/finance_entries"+(importing?"?on_conflict=household_id,import_key":""),{method:"POST",body:payload,headers:{Prefer:importing?"resolution=ignore-duplicates,return=representation":"return=representation"}});
    return result.length;
  }
  async function update(id,patch){
    if(demo){const d=loadDemo(),r=d.records.find(x=>x.id===id);if(!r)throw Error("Lançamento não encontrado.");Object.assign(r,patch);writeDemo(d);return;}
    const data=await rest("/finance_entries?id=eq."+encodeURIComponent(id)+"&household_id=eq."+encodeURIComponent(house),{method:"PATCH",body:patch,headers:{Prefer:"return=representation"}});if(!data.length)throw Error("Lançamento não encontrado ou sem acesso.");
  }
  async function remove(id){
    if(demo){const d=loadDemo();d.records=d.records.filter(x=>x.id!==id);writeDemo(d);return;}
    const data=await rest("/finance_entries?id=eq."+encodeURIComponent(id)+"&household_id=eq."+encodeURIComponent(house),{method:"DELETE",headers:{Prefer:"return=representation"}});if(!data.length)throw Error("Lançamento não encontrado ou sem acesso.");
  }
  // Exclui somente o grupo de parcelas simples da família autorizada.
  // Uma única operação evita a exclusão parcial de um grupo.
  async function removeGroup(groupId){
    if(!groupId)throw Error("Parcelamento inválido.");
    if(demo){
      const d=loadDemo();
      const count=d.records.filter(r=>r.group_id===groupId&&!r.plan_id).length;
      if(!count)throw Error("Parcelamento não encontrado.");
      d.records=d.records.filter(r=>r.group_id!==groupId||r.plan_id);
      writeDemo(d);
      return count;
    }
    const data=await rest("/finance_entries?group_id=eq."+encodeURIComponent(groupId)+"&plan_id=is.null&household_id=eq."+encodeURIComponent(house),{
      method:"DELETE",headers:{Prefer:"return=representation"}
    });
    if(!Array.isArray(data)||!data.length)throw Error("Parcelamento não encontrado ou sem acesso.");
    return data.length;
  }
  async function removeGroup(groupId) {
    if (!groupId) {
        throw Error("Parcelamento inválido.");
    }

    if (demo) {
        const d = loadDemo();

        d.records = d.records.filter(
            r => r.group_id !== groupId || r.plan_id
        );

        writeDemo(d);
        return;
    }

    const data = await rest(
        "/finance_entries?group_id=eq." +
        encodeURIComponent(groupId) +
        "&plan_id=is.null&household_id=eq." +
        encodeURIComponent(house),
        {
            method: "DELETE",
            headers: {
                Prefer: "return=representation"
            }
        }
    );

    if (!data.length) {
        throw Error("Parcelamento não encontrado.");
    }
}

  async function createPlan(plan,entries){
    if(demo){const d=loadDemo();d.plans.push(plan);d.records.push(...entries);writeDemo(d);return;}
    await rest("/rpc/create_finance_plan",{method:"POST",body:{p_household:house,p_plan:plan,p_entries:entries}});
  }
  async function removePlan(id){
    if(demo){const d=loadDemo();d.plans=d.plans.filter(p=>p.id!==id);d.records=d.records.filter(r=>r.plan_id!==id);writeDemo(d);return;}
    const data=await rest("/finance_plans?id=eq."+encodeURIComponent(id)+"&household_id=eq."+encodeURIComponent(house),{method:"DELETE",headers:{Prefer:"return=representation"}});if(!data.length)throw Error("Parcelamento não encontrado.");
  }
  window.API={configured,login,restore,startDemo,logout,get,insert,update,remove,removeGroup,createPlan,removePlan,isDemo:()=>demo};
})();
