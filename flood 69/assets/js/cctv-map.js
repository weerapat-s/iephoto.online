/** Metro camera workspace. Pixel grid groups dense/co-located cameras without shifting coordinates. */
window.MetroCctvMap = (() => {
    let map, layer, initialized = false, sources = [], cameras = [], dwr = [], highway = [], providers = {}, page = 0, selected = '', groupSelection = null;
    const states = new Map(), pageSize = 30;
    const $ = id => document.getElementById(id);
    const names = { floodbangkok: 'Flood Bangkok', pakkret: 'ปากเกร็ด CCTV', rangsit: 'เทศบาลนครรังสิต', dwr: 'กรมทรัพยากรน้ำ', longdo: 'Longdo / iTIC' };
    const colors = { floodbangkok: '#ec4899', pakkret: '#a78bfa', rangsit: '#2dd4bf', dwr: '#38bdf8', longdo: '#fbbf24' };
    const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const valid = cam => Number.isFinite(Number(cam.lat)) && Number.isFinite(Number(cam.lng)) && Number(cam.lat) >= 5 && Number(cam.lat) <= 21 && Number(cam.lng) >= 97 && Number(cam.lng) <= 106;
    function all() {
        return [...cameras, ...dwr.map(cam => ({ ...cam, id: 'dwr-' + cam.id, rawId: cam.id, provider: 'dwr' })),
            ...highway.map(cam => ({ ...cam, id: 'longdo-' + cam.id, rawId: cam.id, provider: 'longdo', name: cam.title }))].filter(valid);
    }
    function filtered(viewport = false) {
        const q = ($('metroCameraSearch').value || '').trim().toLowerCase();
        const province = $('metroCameraProvince').value, provider = $('metroCameraProvider').value;
        const bounds = map.getBounds();
        return all().filter(cam => (!province || cam.province === province) && (!provider || cam.provider === provider)
            && (!q || [cam.name,cam.code,cam.site,cam.province,names[cam.provider]].join(' ').toLowerCase().includes(q))
            && (cam.provider !== 'dwr' || $('toggleLayerCctv').checked) && (cam.provider !== 'longdo' || $('toggleLayerHighwayCctv').checked)
            && (!groupSelection || groupSelection.has(cam.id))
            && (!viewport || bounds.contains([Number(cam.lat),Number(cam.lng)])));
    }
    function sourceLinks() {
        const province = $('metroCameraProvince').value;
        $('metroSourceLinks').innerHTML = sources.filter(source => !province || source.province === province || source.province === 'ทุกพื้นที่').map(source => `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(source.name)}</span><small>${source.mapped ? 'มีข้อมูลบนแผนที่' : 'เปิดระบบต้นทาง'} <i class="fa-solid fa-arrow-up-right-from-square"></i></small></a>`).join('');
    }
    function renderList() {
        const list = filtered($('metroCameraInView').checked);
        page = Math.min(page, Math.max(0,Math.ceil(list.length/pageSize)-1));
        $('metroCameraCount').textContent = list.length.toLocaleString('th-TH') + ' กล้อง';
        for (const [provider, count] of [['dwr', dwr.length], ['longdo', highway.length]]) document.querySelectorAll('[data-cctv-count="'+provider+'"]').forEach(node=>node.textContent=count || '…');
        $('metroTotalCount').textContent = all().length.toLocaleString('th-TH') + ' กล้องในทะเบียน';
        const rows = list.slice(page*pageSize, (page+1)*pageSize);
        $('metroCameraList').innerHTML = rows.length ? rows.map(cam => `<button type="button" class="metro-camera-row ${selected === cam.id ? 'selected' : ''}" data-camera-id="${esc(cam.id)}"><span class="metro-camera-icon" style="--camera-color:${colors[cam.provider]}"><i class="fa-solid fa-video"></i></span><span class="metro-camera-label"><strong>${esc(cam.name || cam.code)}</strong><small>${esc(names[cam.provider])} · ${esc(cam.province || 'ไม่ระบุจังหวัด')}</small><small>${states.get(cam.id) === 'ready' ? 'รับภาพได้' : states.get(cam.id) === 'offline' ? 'ภาพไม่พร้อมใช้งาน' : states.get(cam.id) === 'stale' ? 'ภาพเก่า' : 'เปิดเพื่อตรวจสอบภาพ'} · ${esc(cam.code || '')}</small></span><i class="fa-solid fa-chevron-right"></i></button>`).join('') : '<div class="metro-empty"><i class="fa-solid fa-magnifying-glass"></i><strong>ไม่พบกล้องในเงื่อนไขนี้</strong><span>ลองย้ายแผนที่ เปลี่ยนคำค้น หรือกดล้างตัวกรอง</span></div>';
        $('metroCameraPage').textContent = list.length ? `${page*pageSize+1}–${Math.min((page+1)*pageSize,list.length)} / ${list.length}` : '0 รายการ';
        $('metroCameraPrev').disabled = page === 0; $('metroCameraNext').disabled = (page+1)*pageSize >= list.length;
        $('metroClearGroup').hidden = !groupSelection;
    }
    function renderMarkers() {
        layer.clearLayers();
        if (!$('toggleLayerMetroCctv').checked) return;
        const groups = new Map();
        for (const cam of filtered()) {
            const point = map.project([Number(cam.lat),Number(cam.lng)],map.getZoom());
            const size = map.getZoom() < 14 ? 58 : 28;
            const key = Math.floor(point.x/size) + ':' + Math.floor(point.y/size);
            if (!groups.has(key)) groups.set(key,[]); groups.get(key).push(cam);
        }
        for (const group of groups.values()) {
            const cam = group[0];
            const center = [group.reduce((sum,c)=>sum+Number(c.lat),0)/group.length,group.reduce((sum,c)=>sum+Number(c.lng),0)/group.length];
            const icon = L.divIcon({className:'metro-marker-wrap',iconSize:[38,38],iconAnchor:[19,19],html:`<span class="metro-map-marker ${group.length > 1 ? 'cluster' : ''}" style="--camera-color:${colors[cam.provider]}">${group.length > 1 ? group.length : '<i class="fa-solid fa-video"></i>'}</span>`});
            const marker = L.marker(center,{icon,zIndexOffset:950}).addTo(layer);
            marker.bindTooltip(group.length > 1 ? `${group.length} กล้อง · คลิกเพื่อเลือก` : esc(cam.name),{direction:'top'});
            marker.on('click', () => {
                if (group.length === 1) { select(cam.id); return; }
                groupSelection = new Set(group.map(c=>c.id)); page=0; $('metroCameraInView').checked=false;
                renderList();
                const positions = group.map(c=>[Number(c.lat),Number(c.lng)]);
                map.fitBounds(L.latLngBounds(positions),{padding:[65,65],maxZoom:17,animate:false});
                const content = document.createElement('div'); content.className='metro-cluster-popup';
                const title = document.createElement('strong');title.textContent=`เลือกจาก ${group.length} กล้องในบริเวณนี้`;content.append(title);
                for (const c of group.slice(0,12)) {
                    const button=document.createElement('button');button.textContent=(c.name || c.code)+' · '+names[c.provider];button.type='button';button.dataset.cameraId=c.id;content.append(button);
                }
                if (group.length > 12) { const more=document.createElement('small');more.textContent='ดูกล้องทั้งหมดในรายการด้านข้าง';content.append(more); }
                L.popup({maxWidth:320,className:'glass-leaflet-popup'}).setLatLng(center).setContent(content).openOn(map);
            });
        }
    }
    function render() { renderMarkers(); renderList(); sourceLinks(); }
    function locate(cam) {
        if (window.switchMobileTab) window.switchMobileTab('tab-map');
        $('toggleLayerMetroCctv').checked=true;
        map.flyTo([Number(cam.lat),Number(cam.lng)],16);
        document.getElementById('twwLeafletMap').scrollIntoView({behavior:'smooth',block:'center'});
    }
    function select(id) {
        const cam = all().find(c=>c.id===id);if (!cam) return;
        selected=id;renderList();
        if (cam.provider==='dwr') { WaterWatchMap.openCctvViewerById(cam.rawId);return; }
        if (cam.provider==='longdo') { WaterWatchMap.openHighwayCctvViewerById(cam.rawId);return; }
        CctvViewer.open({id:cam.id,name:cam.name+' · '+cam.code,code:cam.code,providerName:names[cam.provider],province:cam.province,
            lat:Number(cam.lat),lng:Number(cam.lng),sourceUrl:cam.sourceUrl,
            snapshot:cam.snapshotUrl ? './api/metropolitan-media.php?id='+encodeURIComponent(cam.id)+'&mode=snapshot' : '',
            video:cam.videoUrl && cam.provider!=='floodbangkok' ? './api/metropolitan-media.php?id='+encodeURIComponent(cam.id)+'&mode=video' : '',locate:()=>locate(cam)});
    }
    function updateFreshness() {
        const dates=Object.values(providers).map(p=>Date.parse(p.timestamp)).filter(Number.isFinite);
        const stale=Object.values(providers).some(p=>p.stale || p.error);
        $('metroRegistryStatus').textContent = (stale ? 'มีทะเบียนเดิม • ' : 'ทะเบียนพิกัด • ') + (dates.length ? new Date(Math.min(...dates)).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'}) : 'ไม่ทราบเวลา');
    }
    async function load(refresh=false) {
        const status=$('metroRegistryStatus'), button=$('metroRefreshCameras');button.disabled=true;
        status.textContent=refresh?'กำลังตรวจทะเบียนกล้องกับต้นทาง…':'กำลังโหลดพิกัดกล้อง…';
        try {
            if (!refresh) {
                const response=await fetch('./api/metropolitan-cctv.php');if (!response.ok) throw Error();
                const data=await response.json();cameras=data.cameras;sources=data.sources;providers=data.providers;
            } else {
                const results=await Promise.allSettled(['floodbangkok','pakkret','rangsit'].map(async provider=>{
                    const response=await fetch('./api/metropolitan-cctv.php?provider='+provider+'&refresh=true');if (!response.ok) throw Error();
                    const data=await response.json();cameras=cameras.filter(c=>c.provider!==provider).concat(data.cameras);Object.assign(providers,data.providers);
                }));
                if (results.every(result=>result.status==='rejected')) throw Error();
            }
            updateFreshness();render();
        } catch (error) { status.textContent='โหลดทะเบียนไม่ได้ • กดลองใหม่'; } finally { button.disabled=false; }
    }
    function init(instance) {
        if (initialized) return;initialized=true;map=instance;layer=L.layerGroup().addTo(map);
        WaterWatchMap.useUnifiedCameraLayer();
        const existing=WaterWatchMap.getCameras();dwr=existing.dwr;highway=existing.highway;
        for (const id of ['metroCameraSearch','metroCameraProvince','metroCameraProvider','metroCameraInView','toggleLayerMetroCctv']) {
            $(id).addEventListener(id==='metroCameraSearch'?'input':'change',()=>{page=0;groupSelection=null;map.closePopup();render();});
        }
        $('metroCameraProvince').addEventListener('change',()=>{
            const presets={'กรุงเทพมหานคร':'bangkok','นนทบุรี':'nonthaburi','ปทุมธานี':'pathumthani'};
            WaterWatchMap.applyPreset(presets[$('metroCameraProvince').value] || 'metropolitan');
        });
        $('metroCameraList').addEventListener('click',event=>{const row=event.target.closest('[data-camera-id]');if(row) select(row.dataset.cameraId);});
        $('metroCameraPrev').onclick=()=>{page--;renderList();};$('metroCameraNext').onclick=()=>{page++;renderList();};
        $('metroClearGroup').onclick=()=>{groupSelection=null;render();};
        $('metroClearFilters').onclick=()=>{ map.closePopup(); $('metroCameraSearch').value='';$('metroCameraProvince').value='';$('metroCameraProvider').value='';$('metroCameraInView').checked=false;groupSelection=null;page=0;render(); };
        $('metroRefreshCameras').onclick=()=>load(true);
        $('metroToggleList').onclick=()=>{
            const container=document.querySelector('.tww-map-container');const collapsed=container.classList.toggle('camera-list-collapsed');
            $('metroToggleList').setAttribute('aria-expanded',String(!collapsed));$('metroToggleList').textContent=collapsed?'แสดงรายชื่อกล้อง':'ซ่อนรายชื่อกล้อง';
            setTimeout(()=>map.invalidateSize(),240);
        };
        $('metroMapFullscreen').onclick=()=>WaterWatchMap.toggleMapFullscreen();
        $('metroToggleRanking').onclick=()=>{
            const grid=document.querySelector('.dwr-map-layout-grid');const expanded=grid.classList.toggle('show-water-ranking');
            $('metroToggleRanking').setAttribute('aria-expanded',String(expanded));setTimeout(()=>map.invalidateSize(),240);
        };
        map.getContainer().addEventListener('click', event => {
            const button = event.target.closest('.metro-cluster-popup [data-camera-id]');
            if (button) { event.stopPropagation(); select(button.dataset.cameraId); }
        }, true);
        map.on('moveend',()=>{page=0;render();});
        window.addEventListener('cctv:dwr',event=>{dwr=event.detail;render();});
        window.addEventListener('cctv:highway',event=>{highway=event.detail;render();});
        window.addEventListener('cctv:status',event=>{states.set(event.detail.id,event.detail.state);renderList();});
        load();
    }
    return { init, select, refresh: () => render(), isActive: () => initialized };
})();
