import {createClient} from 'npm:@supabase/supabase-js@2'
import {z} from 'npm:zod@4'

const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const origins=(Deno.env.get('PORTAL_ORIGINS')??Deno.env.get('PORTAL_PUBLIC_URL')??'http://localhost:5173').split(',').map(value=>new URL(value.trim()).origin)
const schema=z.union([
  z.object({receipt:z.uuid()}),
  z.object({group:z.uuid(),name:z.string().trim().min(2).max(200),email:z.email().max(160),
    phone:z.string().regex(/^[+]?[0-9]{7,15}$/),region:z.enum(['akmola','other']),district:z.string().trim().min(2).max(100),
    org_type:z.enum(['school','kindergarten','college','other']),organization:z.string().trim().max(200),
    position:z.string().trim().min(2).max(120),consent:z.literal(true)}),
])
Deno.serve(async req=>{
  const requestOrigin=req.headers.get('Origin')
  const headers={'Access-Control-Allow-Origin':requestOrigin&&origins.includes(requestOrigin)?requestOrigin:origins[0],Vary:'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers})
  if(req.method==='OPTIONS') return new Response(null,{headers})
  if(req.method!=='POST') return json({code:'method'},405)
  const parsed=schema.safeParse(await req.json().catch(()=>null))
  if(!parsed.success) return json({code:'invalid_enrollment'})
  const p=parsed.data
  const {data,error}='receipt' in p?await db.rpc('resume_enrollment',{p_id:p.receipt}):await db.rpc('register_learner',{
    p_group:p.group,p_name:p.name,p_email:p.email,p_phone:p.phone,p_region:p.region,p_district:p.district,
    p_org_type:p.org_type,p_organization:p.organization,p_position:p.position,p_consent:p.consent,
  })
  if(error){
    const known=['group_full','group_unavailable','rate_limited','applications_disabled','invalid_enrollment','already_registered']
    return json({code:error.code==='23505'?'already_registered':known.includes(error.message)?error.message:'error'})
  }
  return json(data[0])
})
