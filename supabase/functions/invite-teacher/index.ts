import { createClient } from 'npm:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const schema = z.object({ email: z.string().trim().toLowerCase().max(160).regex(/^[a-z0-9._%+-]+@orleu\.edu\.kz$/), teacherId: z.uuid() })
Deno.serve(async (req) => {
  const origin = req.headers.get('Origin')
  const allowed = (Deno.env.get('PORTAL_ORIGINS') || 'http://localhost:5173').split(',').map(x => x.trim())
  const headers = {
    'Access-Control-Allow-Origin': origin && allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
  const reply = (status: number, code: string) => Response.json({code},{status,headers})
  if (origin && !allowed.includes(origin)) return reply(403,'forbidden')
  if (req.method === 'OPTIONS') return new Response(null,{headers})
  if (req.method !== 'POST') return reply(405,'method')
  const bearer = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!bearer) return reply(401,'unauthorized')
  const client = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error} = await client.auth.getUser(bearer)
  if (error || !user) return reply(401,'unauthorized')
  const admin = await client.from('profiles').select('role,blocked,password_change_required').eq('id',user.id).maybeSingle()
  if (admin.data?.role !== 'admin' || admin.data.blocked || admin.data.password_change_required) return reply(403,'forbidden')
  const body = await req.text()
  if (body.length > 2000) return reply(400,'invalid')
  const parsed = schema.safeParse(await new Response(body).json().catch(()=>null))
  if (!parsed.success) return reply(400,'invalid')
  const {email,teacherId} = parsed.data
  const teacher = await client.from('teachers').select('id,profile_id').eq('id',teacherId).maybeSingle()
  if (!teacher.data || teacher.data.profile_id) return reply(409,'profile_unavailable')
  const {data,error:inviteError} = await client.auth.admin.inviteUserByEmail(email,
    {redirectTo:new URL('/login',origin || allowed[0]).href})
  if (inviteError || !data.user) return reply(409,'invite_failed')
  const profile = await client.from('profiles').insert({id:data.user.id,role:'teacher'})
  const link = profile.error ? null : await client.from('teachers').update({profile_id:data.user.id})
    .eq('id',teacherId).is('profile_id',null).select('id').maybeSingle()
  if (!link?.data) {
    await client.auth.admin.deleteUser(data.user.id)
    return reply(409,'profile_unavailable')
  }
  await client.from('audit_logs').insert({actor_id:user.id,entity:'profiles',operation:'INVITE',entity_id:data.user.id})
  return reply(201,'invited')
})
