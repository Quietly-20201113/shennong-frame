import type { MapAddressPoint, MapLocationConfiguration, MapLocationOptions, MapLocationSession, MapPoint } from './types';

const REQUEST_TIMEOUT_MS = 15_000;
export class MapLocationError extends Error {
  constructor(public readonly code: string) { super(code); this.name = 'MapLocationError'; }
}

export function validateMapLocationConfiguration(configuration: MapLocationConfiguration) {
  const sdk = new URL(configuration.sdkUrl);
  if (sdk.protocol !== 'https:' || sdk.hostname !== 'webapi.amap.com' || sdk.pathname !== '/maps' || sdk.username || sdk.password || !sdk.searchParams.get('key')) throw new MapLocationError('MAP_INVALID_CONFIGURATION');
  if (configuration.serviceHost && configuration.securityJsCode) throw new MapLocationError('MAP_INVALID_CONFIGURATION');
  if (configuration.serviceHost) {
    const host = new URL(configuration.serviceHost);
    if (host.protocol !== 'https:' || host.username || host.password || host.search || host.hash) throw new MapLocationError('MAP_INVALID_CONFIGURATION');
  }
}

export async function createMapLocationSession(container: HTMLElement, configuration: MapLocationConfiguration, options: MapLocationOptions = {}): Promise<MapLocationSession> {
  validateMapLocationConfiguration(configuration);
  if (options.signal?.aborted) throw new DOMException('Aborted','AbortError');
  const frame = container.ownerDocument.createElement('iframe');
  frame.title = '地图';
  frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('referrerpolicy','origin');
  frame.style.cssText = configuration.showMap === false ? 'display:none' : 'width:100%;height:100%;min-height:240px;border:0';
  const channel = new MessageChannel();
  let disposed = false;
  let sequence = 0;
  const pending = new Map<string, {resolve:(value:unknown)=>void;reject:(error:Error)=>void;cleanup:()=>void}>();
  function destroy() {
    if (disposed) return;
    disposed = true;
    channel.port1.postMessage({command:'dispose'});
    for (const task of pending.values()) {task.cleanup();task.reject(new DOMException('Aborted','AbortError'));}
    pending.clear(); channel.port1.close(); frame.remove();
    options.signal?.removeEventListener('abort',destroy);
  }
  function request(command: string, value: unknown, signal?: AbortSignal, key?: string): Promise<unknown> {
    if (disposed || signal?.aborted) return Promise.reject(new DOMException('Aborted','AbortError'));
    const id = key ?? String(++sequence);
    return new Promise((resolve,reject)=>{
      const cancel = () => {const task=pending.get(id);if(task){task.cleanup();pending.delete(id);reject(new DOMException('Aborted','AbortError'));}};
      const timer=setTimeout(()=>{const task=pending.get(id);if(task){task.cleanup();pending.delete(id);reject(new MapLocationError('MAP_TIMEOUT'));}},REQUEST_TIMEOUT_MS);
      const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);};
      pending.set(id,{resolve,reject,cleanup}); signal?.addEventListener('abort',cancel,{once:true});
      if(command!=='ready') channel.port1.postMessage({id,command,value});
    });
  }
  channel.port1.onmessage = event => {
    if (disposed) return;
    const result = event.data;
    if (result?.event === 'point') {options.onPoint?.(result.point as MapPoint);return;}
    const task=pending.get(String(result?.id));
    if (!task) return;
    pending.delete(String(result.id)); task.cleanup();
    if(result.error) task.reject(new MapLocationError(String(result.error))); else task.resolve(result.value);
  };
  channel.port1.start();
  options.signal?.addEventListener('abort',destroy,{once:true});
  const ready=request('ready',null,undefined,'ready');
  frame.onload=()=>{
    if(disposed || !frame.contentWindow) return;
    frame.onload=null;
    frame.contentWindow.postMessage('shennong-map-session','*',[channel.port2]);
    channel.port1.postMessage({command:'initialize',value:structuredClone(configuration)});
  };
  frame.src=new URL('./frame.html',import.meta.url).href; container.appendChild(frame);
  try {await ready;} catch(error) {destroy();throw error;}
  return {
    async searchAddress(address,signal) {
      const result=await request('search',address,signal) as {points:Array<MapAddressPoint|null>};
      return result.points;
    },
    async reverseAddress(point,signal) {return await request('reverse',point,signal) as string;},
    async moveTo(point) {await request('center',point);},
    destroy,
  };
}

