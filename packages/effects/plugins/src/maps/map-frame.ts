// SDK globals live only inside this opaque-origin frame, never on the application window.
export const MAP_FRAME_DOCUMENT = String.raw`<!doctype html><html><head><meta charset="utf-8"><style>html,body,#map{height:100%;margin:0}</style></head><body><div id="map"></div><script>
(() => {
  let port, map, marker, disposed = false, pointRevision = 0;
  const point = value => {
    if (!value) return null;
    const longitude = Number(typeof value.getLng === 'function' ? value.getLng() : value.lng ?? value.longitude);
    const latitude = Number(typeof value.getLat === 'function' ? value.getLat() : value.lat ?? value.latitude);
    return Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90
      ? { longitude: Number(longitude.toFixed(7)), latitude: Number(latitude.toFixed(7)) } : null;
  };
  const errorCode = value => typeof value === 'string' && /^[A-Z0-9_]{1,120}$/.test(value) ? value : 'MAP_REQUEST_FAILED';
  function reply(id, value, error) { if (!disposed) port.postMessage({id, value, error}); }
  function select(event) {
    const selected = point(event && event.lnglat);
    if (!selected || disposed) return;
    pointRevision++;
    marker.setPosition([selected.longitude,selected.latitude]); marker.setMap(map);
    port.postMessage({event:'point', point:selected});
  }
  function initialize(config) {
    if (config.serviceHost) window._AMapSecurityConfig = {serviceHost:config.serviceHost};
    else if (config.securityJsCode) window._AMapSecurityConfig = {securityJsCode:config.securityJsCode};
    const script = document.createElement('script');
    script.src = config.sdkUrl;
    script.onerror = () => reply('ready',null,'MAP_LOAD_FAILED');
    script.onload = () => {
      if (disposed) return;
      if (!window.AMap || !AMap.Geocoder) return reply('ready',null,'MAP_LOAD_FAILED');
      try {
        if (config.showMap !== false) {
          const center = point(config.center);
          map = new AMap.Map('map',{resizeEnable:true,zoom:center?16:5,center:center?[center.longitude,center.latitude]:[104.937478,35.439575]});
          marker = new AMap.Marker({draggable:true});
          if (center) {marker.setPosition([center.longitude,center.latitude]);marker.setMap(map);}
          else if (config.city) map.setCity(config.city);
          map.on('click',select); marker.on('dragend',select);
        }
        reply('ready',true);
      } catch (_) {reply('ready',null,'MAP_LOAD_FAILED');}
    };
    document.head.appendChild(script);
  }
  function receive(event) {
    if (event.source !== parent || !event.ports[0] || event.data !== 'shennong-map-session') return;
    window.removeEventListener('message',receive);
    port = event.ports[0];
    port.onmessage = event => {
      if (disposed) return;
      const {id, command, value} = event.data;
      if (command === 'initialize') {initialize(value);return;}
      if (command === 'dispose') {
        disposed=true; if (map) map.destroy(); port.close(); return;
      }
      if (command === 'center') {
        const location=point(value);
        if (map && location) {map.setZoomAndCenter(16,[location.longitude,location.latitude]);}
        reply(id,null);return;
      }
      const revision=pointRevision;
      const geocoder=new AMap.Geocoder({batch:Array.isArray(value)});
      if (command === 'search') {
        geocoder.getLocation(value,(status,result)=>{
          if (status !== 'complete' || !Array.isArray(result && result.geocodes)) {reply(id,null,errorCode(result && result.info || result));return;}
          const points=result.geocodes.map(item=>{
            const location=point(item && item.location);
            return location ? {...location,province:String(item.province||''),city:String(item.city||''),district:String(item.district||'')} : null;
          });
          reply(id,{points,revision});
        });
      } else if (command === 'reverse') {
        const location=point(value);
        if (!location) {reply(id,null,'MAP_INVALID_POINT');return;}
        geocoder.getAddress([location.longitude,location.latitude],(status,result)=>{
          const address=result && result.regeocode && result.regeocode.formattedAddress;
          if (status !== 'complete' || typeof address !== 'string' || !address.trim()) {reply(id,null,errorCode(result && result.info || result));return;}
          reply(id,address.trim());
        });
      }
    };
    port.start();
  }
  window.addEventListener('message',receive);
})();
</script></body></html>`;

