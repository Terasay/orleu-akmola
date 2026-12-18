import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest'

type Row=Record<string,unknown>
const state=vi.hoisted(()=>({tables:{} as Record<string,Record<string,unknown>[]>,users:[] as {id:string;email:string;password:string}[],mail:true,actor:''}))
const admin='90000000-0000-4000-8000-000000000001'
const staff='90000000-0000-4000-8000-000000000002'
const card='90000000-0000-4000-8000-000000000003'
// In-memory stand-in for the calls the function makes to Supabase Auth and PostgREST.
vi.mock('npm:@supabase/supabase-js@2',()=>{
  const from=(table:string)=>{
    const filters:((row:Row)=>boolean)[]=[]
    let change:Row|null=null
    const run=()=>{
      const rows=state.tables[table].filter(row=>filters.every(test=>test(row)))
      if(change) rows.forEach(row=>Object.assign(row,change))
      return rows
    }
    const query={
      select:()=>query,
      eq:(key:string,value:unknown)=>{filters.push(row=>row[key]===value);return query},
      is:(key:string,value:unknown)=>{filters.push(row=>(row[key]??null)===value);return query},
      update:(values:Row)=>{change=values;return query},
      insert:async(row:Row)=>{state.tables[table].push({...row});return {data:null,error:null}},
      maybeSingle:async()=>({data:run()[0]??null,error:null}),
      then:(done:(value:unknown)=>unknown)=>Promise.resolve({data:run(),error:null}).then(done),
    }
    return query
  }
  return {createClient:()=>({from,
    rpc:async(_name:string,p:Row)=>{
      const row=state.tables.profiles.find(item=>item.id===p.p_target)!
      for(const [key,value] of [['role',p.p_role],['blocked',p.p_blocked],['permissions',p.p_permissions],['password_change_required',p.p_password]] as const) if(value!==null) row[key]=value
      return {error:null}
    },
    auth:{getUser:async()=>({data:{user:state.actor?{id:state.actor}:null},error:null}),
      resetPasswordForEmail:async()=>({error:state.mail?null:{message:'smtp'}}),
      admin:{
        listUsers:async()=>({data:{users:state.users},error:null}),
        getUserById:async(id:string)=>({data:{user:state.users.find(user=>user.id===id)??null}}),
        createUser:async({email,password}:{email:string;password:string})=>{
          if(state.users.some(user=>user.email===email)) return {data:{user:null},error:{code:'email_exists'}}
          const user={id:crypto.randomUUID(),email,password}
          state.users.push(user)
          return {data:{user},error:null}
        },
        updateUserById:async(id:string,values:Row)=>{Object.assign(state.users.find(user=>user.id===id)??{},values);return {error:null}},
        deleteUser:async(id:string)=>{
          state.users=state.users.filter(user=>user.id!==id)
          state.tables.profiles=state.tables.profiles.filter(row=>row.id!==id)
          return {error:null}
        },
      }},
  })}
})
let handler:(request:Request)=>Promise<Response>
beforeAll(async()=>{
  vi.stubGlobal('Deno',{env:{get:(key:string)=>key==='PORTAL_ORIGINS'?'https://portal.example.test':'value'},serve:(next:typeof handler)=>{handler=next}})
  await import('../supabase/functions/staff-access/index')
})
beforeEach(()=>{
  state.actor=admin
  state.mail=true
  state.users=[{id:admin,email:'admin@orleu.edu.kz',password:''},{id:staff,email:'staff@orleu.edu.kz',password:''}]
  state.tables={audit_logs:[],teachers:[{id:card,profile_id:null}],profiles:[
    {id:admin,name:'',role:'admin',blocked:false,permissions:null,password_change_required:false},
    {id:staff,name:'Демо',role:'staff',blocked:false,permissions:['reports'],password_change_required:false}]}
})
const call=async(body:object)=>{
  const response=await handler(new Request('https://function.example.test',{method:'POST',headers:{Authorization:'Bearer x',Origin:'https://portal.example.test'},body:JSON.stringify(body)}))
  return {status:response.status,body:await response.json()}
}
const account={action:'create',email:'new@orleu.edu.kz',name:'Демо сотрудник',role:'staff',permissions:['payments'],password:'temporary-password'}
describe('staff accounts',()=>{
  it('creates staff and lists them with e-mail',async()=>{
    expect((await call(account)).status).toBe(201)
    expect((await call({action:'list'})).body).toContainEqual(expect.objectContaining({email:'new@orleu.edu.kz',name:'Демо сотрудник',role:'staff',permissions:['payments']}))
    expect(state.tables.profiles.at(-1)).toMatchObject({password_change_required:true})
    expect(await call(account)).toEqual({status:409,body:{code:'email_taken'}})
  })
  it('links a teacher account to one free teacher card',async()=>{
    const teacher={...account,role:'teacher',permissions:['courses']}
    expect((await call(teacher)).body.code).toBe('profile_unavailable')
    expect((await call({...teacher,teacherId:card})).status).toBe(201)
    expect(state.tables.teachers[0].profile_id).toBe(state.users.at(-1)!.id)
    expect((await call({...teacher,email:'second@orleu.edu.kz',teacherId:card})).body.code).toBe('profile_unavailable')
    expect(state.users).toHaveLength(3)
  })
  it('changes rights, blocks, resets and removes other accounts but not the own one',async()=>{
    expect((await call({action:'save',id:staff,role:'staff',blocked:true,name:'Новое имя',permissions:['groups']})).status).toBe(200)
    expect(state.tables.profiles[1]).toMatchObject({name:'Новое имя',blocked:true,permissions:['groups']})
    expect((await call({action:'password',id:staff,password:'another-password'})).status).toBe(200)
    expect(state.tables.profiles[1].password_change_required).toBe(true)
    expect((await call({action:'reset',id:staff})).status).toBe(200)
    state.mail=false
    expect((await call({action:'reset',id:staff})).body.code).toBe('mail_failed')
    expect((await call({action:'remove',id:staff})).status).toBe(200)
    expect(state.users.map(user=>user.id)).toEqual([admin])
    expect((await call({action:'remove',id:admin})).body.code).toBe('own_account')
  })
  it('refuses other roles, foreign domains and anonymous calls',async()=>{
    expect((await call({...account,email:'new@example.test'})).status).toBe(400)
    state.actor=staff
    expect((await call({action:'list'})).status).toBe(403)
    expect((await call({action:'own_password',password:'changed-password'})).status).toBe(403)
    state.tables.profiles[1].password_change_required=true
    expect((await call({action:'own_password',password:'changed-password'})).status).toBe(200)
    expect(state.tables.profiles[1].password_change_required).toBe(false)
    state.actor=''
    expect((await call({action:'list'})).status).toBe(401)
  })
})
