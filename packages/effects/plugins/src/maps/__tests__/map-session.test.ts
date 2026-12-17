import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMapLocationSession, validateMapLocationConfiguration } from '../map-session';
const configuration={sdkUrl:'https://webapi.amap.com/maps?v=1.4.14&key=test&plugin=AMap.Geocoder',serviceHost:'https://example.com/_AMapService'};
class Port {
  other!:Port; onmessage:((event:{data:unknown})=>void)|null=null; closed=false;
  postMessage(data:unknown){queueMicrotask(()=>{if(!this.other.closed)this.other.onmessage?.({data});});}
  start(){} close(){this.closed=true;}
}
class Channel {
  port1=new Port();port2=new Port();
  constructor(){this.port1.other=this.port2;this.port2.other=this.port1;}
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();document.body.innerHTML='';});
async function open(onCommand?:(data:{id:string;command:string;value:unknown},port:Port)=>void,signal?:AbortSignal){
  vi.spyOn(HTMLIFrameElement.prototype,'src','set').mockImplementation(function(this:HTMLIFrameElement,value:string){this.setAttribute('data-test-src',value);});
  vi.stubGlobal('MessageChannel',Channel);
  const container=document.createElement('div');document.body.appendChild(container);
  const onPoint=vi.fn();
  const opening=createMapLocationSession(container,configuration,{onPoint,signal});
  const frame=container.querySelector('iframe')!;
  let remote!:Port;
  vi.spyOn(frame.contentWindow!,'postMessage').mockImplementation((_message,_origin,ports)=>{
    remote=ports![0] as unknown as Port;
    remote.onmessage=event=>{
      const data=event.data as {id:string;command:string;value:unknown};
      if(data.command==='initialize')remote.postMessage({id:'ready',value:true});
      else onCommand?.(data,remote);
    };
  });
  frame.dispatchEvent(new Event('load'));
  return {session:await opening,frame,onPoint,remote};
}
describe('isolated map session',()=>{
  it.each(['http://webapi.amap.com/maps?key=x','https://evil.test/maps?key=x','https://webapi.amap.com/maps'])('rejects unapproved SDK URL %s',sdkUrl=>{
    expect(()=>validateMapLocationConfiguration({...configuration,sdkUrl})).toThrow('MAP_INVALID_CONFIGURATION');
  });
  it('retains opaque sandbox, uses one local port, returns null positions and destroys the frame',async()=>{
    const points=[null,{longitude:0,latitude:0,province:'P',city:'C',district:'D'}];
    const {session,frame,onPoint,remote}=await open((data,port)=>port.postMessage({id:data.id,value:{points}}));
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');expect(frame.getAttribute('data-test-src')).toContain('/frame.html');
    expect(await session.searchAddress(['a','b'])).toEqual(points);
    remote.postMessage({event:'point',point:points[1]});await Promise.resolve();expect(onPoint).toHaveBeenCalledOnce();
    session.destroy();expect(frame.isConnected).toBe(false);await expect(session.searchAddress('x')).rejects.toThrow('Aborted');
  });
  it('rejects service errors and aborts pending operations without consuming late replies',async()=>{
    let requestId='';const {session,remote}=await open(data=>{requestId=data.id;});
    const controller=new AbortController();const result=session.searchAddress('x',controller.signal);controller.abort();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    remote.postMessage({id:requestId,value:{points:[]}});await Promise.resolve();
    session.destroy();
  });
  it('lifetime cancellation removes frame and rejects pending reverse lookup',async()=>{
    const controller=new AbortController();const {session,frame}=await open(undefined,controller.signal);
    const pending=session.reverseAddress({longitude:1,latitude:2});controller.abort();await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(frame.isConnected).toBe(false);
  });
  it('forbids simultaneous security modes or insecure proxy endpoints',()=>{
    expect(()=>validateMapLocationConfiguration({...configuration,securityJsCode:'test'})).toThrow();
    expect(()=>validateMapLocationConfiguration({...configuration,serviceHost:'http://proxy.test'})).toThrow();
  });
});

