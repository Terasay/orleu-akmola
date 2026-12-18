// An open tab keeps the old build after a deployment. It moves to the new one on the next page change, so typed data is not lost.
const current=document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src')
let outdated=false
let checked=Date.now()
async function check(){
  if(!current||outdated||Date.now()-checked<60000) return
  checked=Date.now()
  try{
    const html=await (await fetch('/',{cache:'no-store'})).text()
    outdated=html.includes('/assets/')&&!html.includes(current)
  }catch{/* Offline: check again later. */}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') void check()})
export function pageChanged(){
  if(outdated) window.location.reload()
  else void check()
}
