// Last loaded data. Pages show it at once and refresh it in the background.
// Public data also survives a reload of the tab. Staff and learner data stays in memory only.
const memory=new Map<string,unknown>()
const prefix='orleu-cache:'
const build=import.meta.url
const isPublic=(key:string)=>key.startsWith('public:')

export function cached<T>(key:string|null):T|undefined{
  if(!key) return undefined
  if(!memory.has(key)&&isPublic(key)){
    try{
      const stored=JSON.parse(sessionStorage.getItem(prefix+key)??'null')
      // Another build may expect a different shape.
      if(stored?.build===build) memory.set(key,stored.data)
    }catch{/* The data is loaded again. */}
  }
  return memory.get(key) as T|undefined
}
export function remember(key:string|null,data:unknown){
  if(!key) return
  memory.set(key,data)
  if(!isPublic(key)) return
  try{sessionStorage.setItem(prefix+key,JSON.stringify({build,data}))}catch{/* Storage is full or disabled. */}
}
export function forgetPrivate(){
  for(const key of memory.keys()) if(!isPublic(key)) memory.delete(key)
}
