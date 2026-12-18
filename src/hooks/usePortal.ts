import {useEffect,useRef,useState,useCallback} from 'react'
import type {Session} from '@supabase/supabase-js'
import {chooseDemo,demoStaff,initialInvite,isDemo,supabase} from '../lib/api'
import {cached,forgetPrivate,remember} from '../lib/cache'
import type {Staff} from '../lib/model'

type Loaded<T>={key:string|null;data?:T;error?:boolean}
// The key names the data. Without a key nothing is kept between pages.
export function useLoad<T>(load:()=>Promise<T>,revision:unknown,key:string|null=null){
  const [attempt,setAttempt]=useState(0)
  const [state,setState]=useState<Loaded<T>>({key})
  const data=(state.key===key?state.data:undefined)??cached<T>(key)
  const error=state.key===key&&!!state.error
  useEffect(()=>{
    let current=true
    load().then(data=>{if(current){remember(key,data);setState({key,data})}},
      ()=>{if(current)setState(previous=>({key,data:previous.key===key?previous.data:undefined,error:true}))})
    return ()=>{current=false}
  },[load,revision,attempt,key])
  return {data,error,pending:data===undefined&&!error,
    retry:()=>{setState(previous=>({...previous,error:false}));setAttempt(n=>n+1)}}
}
export function useAuth(){
  const [staff,setStaff]=useState<Staff|null>(()=>isDemo?demoStaff():null)
  const [pending,setPending]=useState(!isDemo&&!!supabase)
  const [inviteMode,setInviteMode]=useState(initialInvite)
  const known=useRef(staff?.id)
  useEffect(()=>{
    function apply(next:Staff|null){
      if(next?.id!==known.current) forgetPrivate()
      known.current=next?.id
      // The same account keeps its object, so open pages are not loaded again.
      setStaff(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next)
    }
    if(isDemo){
      const sync=()=>apply(demoStaff())
      window.addEventListener('orleu-auth',sync)
      return ()=>window.removeEventListener('orleu-auth',sync)
    }
    const client=supabase
    if(!client) return
    let generation=0
    let active=true
    async function sync(session:Session|null,request:number){
      if(!active||request!==generation||!client) return
      // Supabase repeats the sign-in event whenever the tab becomes visible.
      const same=!!session&&session.user.id===known.current
      if(!same) setPending(true)
      try {
        const {data,error}=session?await client.from('profiles').select('id,name,role,blocked,permissions,password_change_required').eq('id',session.user.id).maybeSingle():{data:null,error:null}
        if(active&&request===generation&&!(same&&error)) apply(data&&!data.blocked?{...data,email:session?.user.email}:null)
      } finally {
        if(active&&request===generation) setPending(false)
      }
    }
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='PASSWORD_RECOVERY') setInviteMode(true)
      if(event==='SIGNED_OUT') setInviteMode(false)
      if(event==='TOKEN_REFRESHED') return
      const request=++generation
      setTimeout(()=>void sync(session,request),0)
    })
    return ()=>{ active=false; subscription.unsubscribe() }
  },[])
  const logout=useCallback(async ()=>{
    if(isDemo) chooseDemo(null)
    else await supabase?.auth.signOut()
  },[])
  return {staff,pending,inviteMode,finishInvite:()=>setInviteMode(false),finishPassword:()=>setStaff(s=>s?{...s,password_change_required:false}:s),logout}
}
