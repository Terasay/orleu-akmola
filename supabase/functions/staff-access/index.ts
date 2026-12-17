import {createClient} from 'npm:@supabase/supabase-js@2'
import {z} from 'npm:zod@4'

const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const origins=(Deno.env.get('PORTAL_ORIGINS')??Deno.env.get('PORTAL_PUBLIC_URL')??'http://localhost:5173').split(',').map(value=>new URL(value.trim()).origin)
const password=z.string().min(14).max(72)
const body=z.discriminatedUnion('action',[
  z.object({action:z.literal('list')}),
  z.object({action:z.literal('save'),id:z.uuid(),role:z.enum(['admin','teacher']),blocked:z.boolean(),
    permissions:z.array(z.enum(['courses','groups','learners','attendance','reports'])).max(5)}),
  z.object({action:z.literal('password'),id:z.uuid(),password}),
  z.object({action:z.literal('reset'),id:z.uuid()}),
  z.object({action:z.literal('remove'),id:z.uuid()}),
  z.object({action:z.literal('own_password'),password}),
])

Deno.serve(async req=>{
  const requestOrigin=req.headers.get('Origin')
  const headers={'Access-Control-Allow-Origin':requestOrigin&&origins.includes(requestOrigin)?requestOrigin:origins[0],Vary:'Origin','Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'}
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers})
  if(req.method==='OPTIONS') return new Response(null,{headers})
  if(req.method!=='POST') return json({},405)
  const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'')
  if(!token) return json({},401)
  const {data:{user},error}=await db.auth.getUser(token)
  if(error||!user) return json({},401)
  const {data:actor}=await db.from('profiles').select('role,blocked,password_change_required').eq('id',user.id).maybeSingle()
  if(!actor||actor.blocked) return json({},403)
  const parsed=body.safeParse(await req.json().catch(()=>null))
  if(!parsed.success) return json({},400)
  const command=parsed.data
  if(command.action==='own_password'){
    if(!actor.password_change_required) return json({},403)
    const updated=await db.auth.admin.updateUserById(user.id,{password:command.password})
    if(updated.error) return json({},409)
    const clear=await db.from('profiles').update({password_change_required:false}).eq('id',user.id)
    return json({},clear.error?503:200)
  }
  if(actor.role!=='admin'||actor.password_change_required) return json({},403)
  if(command.action==='list'){
    const rows:{id:string;email?:string}[]=[]
    for(let page=1;;page++){
      const {data,error}=await db.auth.admin.listUsers({page,perPage:200})
      if(error) return json({},503)
      rows.push(...data.users.map(u=>({id:u.id,email:u.email})))
      if(data.users.length<200) break
    }
    const {data,error}=await db.from('profiles').select('id,role,blocked,permissions')
    if(error) return json({},503)
    return json(data.map(p=>({...p,email:rows.find(r=>r.id===p.id)?.email??''})))
  }
  if(command.id===user.id) return json({},403)
  const {data:target}=await db.from('profiles').select('id,blocked').eq('id',command.id).maybeSingle()
  if(!target) return json({},404)
  if(command.action==='save'||command.action==='remove'||command.action==='password'){
    const {error}=await db.rpc('update_staff_access',{p_actor:user.id,p_target:command.id,
      p_role:command.action==='save'?command.role:null,
      p_blocked:command.action==='save'?command.blocked:command.action==='remove'?true:null,
      p_permissions:command.action==='save'?command.permissions:null,p_password:command.action==='password'?true:null})
    if(error) return json({},403)
  }
  if(command.action==='save'){
    // PostgreSQL checks the block even for existing sessions.
    const ban=await db.auth.admin.updateUserById(command.id,{ban_duration:command.blocked?'876000h':'none'})
    if(ban.error) return json({},409)
  }
  if(command.action==='remove'){
    const removed=await db.auth.admin.deleteUser(command.id)
    if(removed.error) return json({},409)
  }
  if(command.action==='password'){
    const updated=await db.auth.admin.updateUserById(command.id,{password:command.password})
    if(updated.error) return json({},409)
  }
  if(command.action==='reset'){
    const account=await db.auth.admin.getUserById(command.id)
    if(!account.data.user?.email) return json({},404)
    const sent=await db.auth.resetPasswordForEmail(account.data.user.email,{redirectTo:origin+'/login'})
    if(sent.error) return json({},409)
  }
  await db.from('audit_logs').insert({actor_id:user.id,entity:'profiles',entity_id:command.id,operation:command.action.toUpperCase()})
  return json({})
})
