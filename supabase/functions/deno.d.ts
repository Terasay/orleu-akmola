// Minimal Deno surface used by the functions, so that npm run check covers them.
declare const Deno:{serve(handler:(request:Request)=>Response|Promise<Response>):void;env:{get(name:string):string|undefined}}
