<?php
/** Public camera directories. Coordinates are imported from the source, never guessed. */
function metroSources(): array {
    return [
        ['id'=>'floodbangkok','name'=>'Flood Bangkok','province'=>'กรุงเทพมหานคร','url'=>'https://floodbangkok.bangkok.go.th/','description'=>'กล้องเฝ้าระวังถนน สำนักการระบายน้ำ กทม.','mapped'=>true],
        ['id'=>'bmatraffic','name'=>'BMA Traffic CCTV','province'=>'กรุงเทพมหานคร','url'=>'http://www.bmatraffic.com/','description'=>'กล้องจราจรตามทางแยก สำนักการจราจรและขนส่ง กทม.','mapped'=>true],
        ['id'=>'ddpm','name'=>'ปภ. ระบบเฝ้าระวังภัยพิบัติตามลุ่มน้ำและชุมชน','province'=>'ทั่วประเทศ','url'=>'https://cctv.disaster.go.th/','description'=>'กล้องวัดระดับน้ำริมแม่น้ำและชุมชนเสี่ยง กรมป้องกันและบรรเทาสาธารณภัย สถานีละ 2 กล้อง','mapped'=>true],
        ['id'=>'bmacctv','name'=>'CCTV Bangkok ขอภาพย้อนหลัง','province'=>'กรุงเทพมหานคร','url'=>'https://cctv.bangkok.go.th/','description'=>'บริการขอภาพกล้อง กทม. ย้อนหลัง 24 ชั่วโมง (ยื่นคำขอที่เว็บต้นทาง)','mapped'=>false],
        ['id'=>'worldflood','name'=>'World Flood CCTV','province'=>'กรุงเทพมหานคร','url'=>'https://world.tehx.dyndns.info/flood','description'=>'รวมกล้องเช็กสถานการณ์น้ำ เปิดดูในระบบต้นทาง','mapped'=>false],
        ['id'=>'longdo','name'=>'Longdo Traffic','province'=>'ทุกพื้นที่','url'=>'https://traffic.longdo.com/','description'=>'กล้องจราจร ทางหลวง และรายงานเหตุการณ์','mapped'=>true],
        ['id'=>'itic','name'=>'iTIC Live','province'=>'ทุกพื้นที่','url'=>'https://live.iticfoundation.org/','description'=>'ภาพกล้อง iTIC ผ่าน Longdo และเหตุการณ์บนถนน','mapped'=>true],
        ['id'=>'pakkret','name'=>'ปากเกร็ด CCTV','province'=>'นนทบุรี','url'=>'https://www.thaiclouderp.com/CCTV_MONITOR/web/pakkred','description'=>'แจ้งวัฒนะ ติวานนท์ ศรีสมาน และพื้นที่ปากเกร็ด','mapped'=>true],
        ['id'=>'nakornnont','name'=>'นครนนท์ GIS','province'=>'นนทบุรี','url'=>'https://nkndatamap.nakornnont.go.th/public','description'=>'แผนที่เมืองและ CCTV เปิดดูในระบบต้นทาง','mapped'=>false],
        ['id'=>'rangsit','name'=>'เทศบาลนครรังสิต','province'=>'ปทุมธานี','url'=>'https://cdp.rangsitcity.go.th/','description'=>'ภาพกล้องตรวจน้ำสะพานแดงและเมืองปทุม','mapped'=>true],
        ['id'=>'thaiwater','name'=>'คลังข้อมูลน้ำแห่งชาติ (ThaiWater)','province'=>'ทั่วประเทศ','url'=>'https://www.thaiwater.net/water/cctv','description'=>'กล้องเขื่อน สะพาน และสถานีวัดน้ำของหน่วยงานรัฐ','mapped'=>true],
        ['id'=>'nst','name'=>'เทศบาลนครนครศรีธรรมราช NST Smart City CCTV','province'=>'นครศรีธรรมราช','url'=>'https://nstcctv.nakhoncity.org/','description'=>'กล้องจราจร หน้าโรงเรียน และจุดเสี่ยงของเทศบาล','mapped'=>true],
        ['id'=>'udon','name'=>'เทศบาลนครอุดรธานี CCTV Streaming','province'=>'อุดรธานี','url'=>'https://www.udoncity.go.th/frontend/web/cctv/map','description'=>'กล้องถนนและวงเวียนในเขตเทศบาล','mapped'=>true],
        ['id'=>'samui','name'=>'เทศบาลนครเกาะสมุย CCTV','province'=>'สุราษฎร์ธานี','url'=>'https://prj.smartsamui.com/samui_cctv/map.php','description'=>'กล้องจราจรและจุดเสี่ยงบนเกาะสมุย เปิดดูภาพที่ระบบต้นทาง','mapped'=>true],
        ['id'=>'dohsite','name'=>'กรมทางหลวง Highway Traffic','province'=>'ทั่วประเทศ','url'=>'https://highwaytraffic.go.th/DOHWeb/Home.aspx','description'=>'กล้องสำรวจปริมาณจราจรบนทางหลวง','mapped'=>true],
        ['id'=>'zoodio','name'=>'Zoodio ถ่ายทอดสดสวนสัตว์','province'=>'ชลบุรี','url'=>'https://www.zoodio.live/th/live-streaming','description'=>'กล้องสดส่วนจัดแสดงสัตว์ สวนสัตว์เปิดเขาเขียว','mapped'=>true],
        ['id'=>'youtube','name'=>'กล้องสดบน YouTube','province'=>'สุราษฎร์ธานี','url'=>'https://www.youtube.com/@TheRealSamuiWebcam','description'=>'The Real Samui Webcam · ถนนของประเทศไทย','mapped'=>true],
        // ระบบกล้องที่ไม่มีทะเบียนพร้อมพิกัดให้ดึง หรือไม่อนุญาตให้ดึงภาพออกมาแสดงที่อื่น — เปิดดูที่เว็บต้นทาง (ใช้เป็นทางสำรองเมื่อภาพในระบบนี้โหลดไม่ได้)
        ['id'=>'maholan','name'=>'Flood CCTV Thailand (maholan)','province'=>'ทั่วประเทศ','url'=>'https://cctv.maholan.net/','description'=>'เว็บรวมกล้องน้ำท่วมกว่า 2,300 ตัว เปิดดูในระบบต้นทาง','mapped'=>false,'fallback'=>true],
        ['id'=>'egat','name'=>'กฟผ. CCTV เขื่อนหลัก','province'=>'ทั่วประเทศ','url'=>'https://egatwater.egat.co.th/RealTimeCCTV','description'=>'ภาพเรียลไทม์ระดับน้ำและการระบายของเขื่อน กฟผ.','mapped'=>true],
        ['id'=>'mekhala','name'=>'กรมทรัพยากรน้ำ Mekhala CCTV','province'=>'ทั่วประเทศ','url'=>'https://mekhala.dwr.go.th/cctv','description'=>'รายงานระดับน้ำพร้อมภาพกล้อง','mapped'=>false],
        ['id'=>'onwr','name'=>'สทนช. National Thaiwater CCTV','province'=>'ทั่วประเทศ','url'=>'https://nationalthaiwater.onwr.go.th/cctv','description'=>'กล้องระดับน้ำของสำนักงานทรัพยากรน้ำแห่งชาติ','mapped'=>false],
        ['id'=>'ddscctv','name'=>'สำนักการระบายน้ำ กทม. กล้องคลอง','province'=>'กรุงเทพมหานคร','url'=>'https://dds.bangkok.go.th/cctv.php','description'=>'กล้องระดับน้ำคลองของ กทม.','mapped'=>false],
        ['id'=>'nontfirst','name'=>'เทศบาลนครนนทบุรี ระดับน้ำ CCTV','province'=>'นนทบุรี','url'=>'https://cctv-nont.firsttech.co.th/','description'=>'กล้องวัดระดับน้ำริมเจ้าพระยาที่ท่าน้ำนนทบุรี','mapped'=>true],
        ['id'=>'saensuk','name'=>'เทศบาลเมืองแสนสุข CCTV','province'=>'ชลบุรี','url'=>'https://saensuk-cctv.localth.ai/','description'=>'กล้องถนนบางแสนสาย 1 ของเทศบาลเมืองแสนสุข','mapped'=>true],
        ['id'=>'huahin','name'=>'เทศบาลเมืองหัวหิน Traffic CCTV','province'=>'ประจวบคีรีขันธ์','url'=>'https://traffic.itac-huahincity.com/','description'=>'กล้องจราจรในเขตเทศบาลเมืองหัวหิน เปิดดูภาพที่ระบบต้นทาง','mapped'=>true],
        ['id'=>'nan','name'=>'Smart City Nan กล้องเฝ้าระวังภัยพิบัติ','province'=>'น่าน','url'=>'https://yotathai-nan.web.app/','description'=>'กล้องระดับน้ำ ประตูระบายน้ำ และทางแยกในเมืองน่าน (เทศบาลเมืองน่าน / CDDP Smart City)','mapped'=>true],
        ['id'=>'loei','name'=>'เทศบาลเมืองเลย CCTV','province'=>'เลย','url'=>'https://www.loeicity.go.th/public/','description'=>'ตำแหน่งกล้องของเทศบาลเมืองเลย (ทะเบียนบน ArcGIS Online)','mapped'=>true],
        ['id'=>'pattaya','name'=>'เมืองพัทยา CCTV Streaming','province'=>'ชลบุรี','url'=>'https://livestream.pattaya.go.th/','description'=>'กล้องถนนและชายหาดราว 600 ตัว (ต้องเข้าสู่ระบบ) — มีหมุดบนแผนที่ที่ศาลาว่าการเมืองพัทยา','mapped'=>false],
        ['id'=>'chiangmai','name'=>'เทศบาลนครเชียงใหม่ CCTV','province'=>'เชียงใหม่','url'=>'https://www.citydata.in.th/chiangmai-municipality/cctv_map_dash/','description'=>'แผนที่กล้องของเทศบาล','mapped'=>false],
        ['id'=>'longdowater','name'=>'Longdo Water','province'=>'กรุงเทพมหานคร','url'=>'https://water.longdo.com/','description'=>'ระดับน้ำคลอง กทม. บนแผนที่ Longdo (ข้อมูลชุดเดียวกับชั้นคลองของระบบนี้)','mapped'=>false],
        ['id'=>'khonkaen','name'=>'เทศบาลนครขอนแก่น แผนที่กล้อง','province'=>'ขอนแก่น','url'=>'https://portal.kkmuni.go.th/kk_camera_map/','description'=>'แผนที่กล้องและจราจรของเทศบาล — มีหมุดบนแผนที่ที่สำนักงานเทศบาล','mapped'=>false],
        ['id'=>'citydata','name'=>'City Data Platform (depa)','province'=>'ทั่วประเทศ','url'=>'https://www.citydata.in.th/','description'=>'แพลตฟอร์มข้อมูลเมืองอัจฉริยะ แดชบอร์ดจราจรและระดับน้ำรายเมือง','mapped'=>false],
        ['id'=>'gistda','name'=>'GISTDA Coastal Radar','province'=>'ชายฝั่งทะเล','url'=>'https://coastalradar.gistda.or.th/app/map/router.php?page=cctv','description'=>'กล้องดูสภาพทะเลที่สถานีเรดาร์ชายฝั่งของ GISTDA 23 สถานี (อ่าวไทยและอันดามัน)','mapped'=>true],
        ['id'=>'ubon','name'=>'เทศบาลนครอุบลราชธานี CCTV','province'=>'อุบลราชธานี','url'=>'https://www.cityub.go.th/web2029/','description'=>'กล้องของเทศบาล — ต้องยืนยันตัวตนด้วย ThaiD ที่เว็บต้นทาง','mapped'=>false],
        ['id'=>'skyline','name'=>'SkylineWebcams Thailand','province'=>'แหล่งท่องเที่ยว','url'=>'https://www.skylinewebcams.com/en/webcam/thailand.html','description'=>'เว็บแคมสดชายหาดและเมืองท่องเที่ยว','mapped'=>false],
        ['id'=>'camscape','name'=>'Camscape Thailand','province'=>'แหล่งท่องเที่ยว','url'=>'https://www.camscape.com/location/thailand/','description'=>'รวมเว็บแคมสดในประเทศไทย','mapped'=>false],
        ['id'=>'webcams24','name'=>'WebCams24 Thailand','province'=>'แหล่งท่องเที่ยว','url'=>'https://webcams24.live/countries/thailand-webcams','description'=>'รวมเว็บแคมสดในประเทศไทย','mapped'=>false],
        ['id'=>'webcamtaxi','name'=>'Webcamtaxi Bangkok','province'=>'กรุงเทพมหานคร','url'=>'https://www.webcamtaxi.com/en/thailand/bangkok.html','description'=>'เว็บแคมสดในกรุงเทพฯ','mapped'=>false],
        ['id'=>'saraburi','name'=>'เทศบาลเมืองสระบุรี CCTV','province'=>'สระบุรี','url'=>'http://cctv.tmsbr.go.th/','description'=>'ระบบ Safe All Streaming ต้องเข้าสู่ระบบ — มีหมุดบนแผนที่ในตัวเมืองสระบุรี','mapped'=>false],
        ['id'=>'hatyai','name'=>'Hatyai City Climate','province'=>'สงขลา','url'=>'https://hatyaicityclimate.org/app/cctv','description'=>'กล้องเฝ้าระวังน้ำท่วมหาดใหญ่ ลุ่มน้ำคลองอู่ตะเภา (SCCCRN · กรมชลประทาน · เทศบาลเมืองคอหงส์)','mapped'=>true]
    ];
}
/**
 * $allowIncompleteChain: เว็บของบางเทศบาลส่งใบรับรองไม่ครบสาย (ขาดใบรับรองกลาง) — เบราว์เซอร์เปิดได้แต่ PHP ตรวจไม่ผ่าน
 * ใช้กับทะเบียนที่ทุกค่าถูกตรวจรูปแบบก่อนเก็บเท่านั้น (พิกัดเป็นตัวเลข ที่อยู่สตรีมต้องตรงโฮสต์ของต้นทาง) และลองแบบตรวจเต็มก่อนเสมอ
 */
function metroFetch(string $url, bool $allowIncompleteChain = false): ?string {
    foreach ($allowIncompleteChain ? [true, false] : [true] as $verify) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>12, CURLOPT_CONNECTTIMEOUT=>5,
            CURLOPT_FOLLOWLOCATION=>false, CURLOPT_USERAGENT=>'WaterWatch/1.0 (public CCTV directory)', CURLOPT_ENCODING=>'',
            CURLOPT_SSL_VERIFYPEER=>$verify, CURLOPT_SSL_VERIFYHOST=>$verify ? 2 : 0]);
        $body = curl_exec($ch); $status = curl_getinfo($ch, CURLINFO_HTTP_CODE); $errno = curl_errno($ch); unset($ch);
        if ($status === 200 && is_string($body)) return $body;
        if ($errno !== 60) break;   // 60 = ตรวจใบรับรองไม่ผ่าน — ปัญหาอื่นไม่ลองซ้ำ
    }
    return null;
}
function metroNormalize(string $provider, string $body): array {
    $cameras = [];
    if ($provider === 'floodbangkok') {
        foreach (json_decode($body, true)['data'] ?? [] as $row) {
            $cameras[] = ['id'=>'floodbangkok-'.$row['id'],'provider'=>$provider,
                'name'=>($row['camera_description'] ?? '') ?: $row['CameraName'],'code'=>$row['CameraName'],
                'site'=>$row['ThingName'],'province'=>'กรุงเทพมหานคร','lat'=>$row['Lat'],'lng'=>$row['Long'],
                'videoUrl'=>$row['LiveStream'] ?? '',
                'snapshotUrl'=>!empty($row['LiveStream']) ? 'https://floodbangkok.bangkok.go.th/api/proxy?rtcUrl='.rawurlencode($row['LiveStream']) : '', 'sourceUrl'=>'https://floodbangkok.bangkok.go.th/'];
        }
    } elseif ($provider === 'pakkret' && preg_match('/const tourStops\s*=\s*(\[.*?\]);/s', $body, $m)) {
        foreach (json_decode($m[1], true) ?? [] as $row) {
            $code = sprintf('CAMPK%03d', $row[2]);
            $cameras[] = ['id'=>'pakkret-'.$row[2],'provider'=>$provider,'name'=>trim($row[1]),'code'=>$code,
                'site'=>trim($row[1]),'province'=>'นนทบุรี','lat'=>$row[0]['lat'],'lng'=>$row[0]['lng'],
                'snapshotUrl'=>'https://www.thaiclouderp.com/src/img.php?name='.$code.'_thumb.jpg',
                'sourceUrl'=>'https://www.thaiclouderp.com/CCTV_MONITOR/web/pakkred'];
        }
    } elseif ($provider === 'rangsit') {
        preg_match_all('/self\.__next_f\.push\((.*?)\)<\/script>/s', $body, $matches);
        foreach ($matches[1] as $raw) {
            $payload = json_decode($raw, true)[1] ?? '';
            if (!is_string($payload) || strpos($payload, '"cameras":') === false) continue;
            // Camera properties precede the optional watch object; read only verified point coordinates.
            preg_match_all('/\{"id":(\d+),"name":("(?:[^"\\\\]|\\\\.)*"),"description":.*?,"latitude":([\d.]+),"longitude":([\d.]+)/s', $payload, $rows, PREG_SET_ORDER);
            foreach ($rows as $row) {
                $name = json_decode($row[2], true);
                $cameras[] = ['id'=>'rangsit-'.$row[1],'provider'=>$provider,'name'=>$name,'code'=>$row[1],
                    'site'=>$name,'province'=>'ปทุมธานี','lat'=>$row[3],'lng'=>$row[4],
                    'snapshotUrl'=>'https://cdp.rangsitcity.go.th/api/flood/snapshot/'.$row[1],
                    'sourceUrl'=>'https://cdp.rangsitcity.go.th/'];
            }
        }
    }
    elseif ($provider === 'thaiwater') {
        // ทะเบียนกล้องของคลังข้อมูลน้ำแห่งชาติ: ภาพอยู่บนเครื่องของแต่ละหน่วยงาน (ส่วนใหญ่เป็น http)
        // ทุกกล้องที่ทะเบียนบอกว่าใช้งานอยู่ถูกเก็บไว้ — กล้องที่ดึงภาพไม่ได้ (เครื่องต้นทางออฟไลน์ หรือเป็นหน้าเว็บ/วิดีโอ) เป็นหมุดที่ลิงก์ไปต้นทาง
        foreach (json_decode($body, true)['data'] ?? [] as $row) {
            $url = trim((string) ($row['cctv_url'] ?? ''));
            if (empty($row['is_active'])) continue;
            $valid = (bool) preg_match('#^https?://[^\s]+$#i', $url);
            $agency = trim((string) ($row['agency']['agency_shortname']['th'] ?? ''));
            $isImage = $valid && ($row['media_type'] ?? '') === 'img';
            $cameras[] = ['id'=>'thaiwater-'.(int)$row['id'],'provider'=>$provider,'name'=>trim((string) ($row['title'] ?? '')),'code'=>'TW'.(int)$row['id'],
                'site'=>trim(($agency !== '' ? $agency.' · ' : '').(string) ($row['basin_name']['th'] ?? '')),'province'=>(string) ($row['geocode']['province_name']['th'] ?? ''),
                'lat'=>$row['lat'] ?? 0,'lng'=>$row['long'] ?? 0,'snapshotUrl'=>$isImage ? $url : '',
                // หน้าเว็บ/วิดีโอของหน่วยงานเอง (https) เปิดตรงได้ — นอกนั้นพาไปหน้ารวมกล้องของคลังข้อมูลน้ำฯ
                'sourceUrl'=>$valid && !$isImage && stripos($url, 'https://') === 0 ? $url : 'https://www.thaiwater.net/water/cctv'];
        }
    } elseif ($provider === 'nst') {
        foreach (json_decode($body, true) ?? [] as $row) {
            $id = (string) ($row['id'] ?? '');
            if (!preg_match('/^[A-Za-z0-9_-]{1,24}$/', $id)) continue;
            $cameras[] = ['id'=>'nst-'.$id,'provider'=>$provider,'name'=>trim((string) ($row['name'] ?? $id)),'code'=>$id,
                'site'=>trim(preg_replace('/^\d+\./u', '', (string) ($row['group'] ?? ''))),'province'=>'นครศรีธรรมราช','lat'=>$row['lat'] ?? 0,'lng'=>$row['lng'] ?? 0,
                'embedUrl'=>'https://nstcctv.nakhoncity.org/cam/'.$id.'_sub/','sourceUrl'=>'https://nstcctv.nakhoncity.org/'];
        }
    } elseif ($provider === 'udon') {
        foreach (json_decode($body, true)['data'] ?? [] as $row) {
            $url = (string) ($row['videoUrl'] ?? '');
            // ต้นทางให้ chunklist ที่ผูกกับรอบการเชื่อมต่อ — ใช้ playlist หลักของสตรีมเดียวกันแทน
            $hls = preg_match('#^(https://streaming\.udoncity\.go\.th(?::\d+)?/live/[A-Za-z0-9_.-]+)/[^/]+\.m3u8$#', $url, $m) ? $m[1].'/playlist.m3u8' : '';
            $cameras[] = ['id'=>'udon-'.(int)$row['id'],'provider'=>$provider,'name'=>trim((string) ($row['title'] ?? '')),'code'=>'UD'.(int)$row['id'],
                'site'=>'เทศบาลนครอุดรธานี','province'=>'อุดรธานี','lat'=>$row['latitude'] ?? 0,'lng'=>$row['longitude'] ?? 0,
                'hlsUrl'=>($row['status'] ?? '') === 'online' ? $hls : '','sourceUrl'=>'https://www.udoncity.go.th/frontend/web/cctv/map'];
        }
    } elseif ($provider === 'samui' && preg_match('/const cameras\s*=\s*(\[.*?\]);/s', $body, $m)) {
        // ภาพสดของสมุยส่งผ่านตัวกลางของเทศบาลซึ่งรับการเชื่อมต่อได้จำกัด — ระบบนี้ไม่ดึงภาพ ให้เปิดดูที่ต้นทาง
        foreach (json_decode($m[1], true) ?? [] as $row) {
            $cameras[] = ['id'=>'samui-'.(int)$row['id'],'provider'=>$provider,'name'=>trim((string) ($row['name'] ?? '')),'code'=>'SM'.(int)$row['id'],
                'site'=>trim((string) ($row['category'] ?? '').' · '.(string) ($row['area'] ?? ''), ' ·'),'province'=>'สุราษฎร์ธานี','lat'=>$row['lat'] ?? 0,'lng'=>$row['lng'] ?? 0,
                'sourceUrl'=>'https://prj.smartsamui.com/samui_cctv/map.php'];
        }
    } elseif ($provider === 'dohsite') {
        // หน้าแผนที่ของกรมทางหลวงฝังจุดติดตั้งพร้อมพิกัดไว้ — ชื่อจุดและที่อยู่สตรีมเติมทีหลังทีละชุด (metroEnrichDoh)
        preg_match_all("/CreateCustomDiv\\(([\\d.]+), ([\\d.]+), '([A-Za-z0-9_-]+)', '<div id=\"pin(\\d+)\"/", $body, $rows, PREG_SET_ORDER);
        foreach ($rows as $row) {
            $cameras[] = ['id'=>'dohsite-'.$row[4],'provider'=>$provider,'name'=>'ทางหลวง '.$row[3],'code'=>$row[3],'site'=>'กล้องสำรวจปริมาณจราจร',
                'province'=>'','lat'=>$row[1],'lng'=>$row[2],'sourceUrl'=>'https://highwaytraffic.go.th/DOHWeb/Home.aspx','dedupe'=>true];
        }
    } elseif ($provider === 'ddpm') {
        // ปภ.: ทะเบียนสถานีจากบริการแผนที่ (ArcGIS) ของกรมฯ — ทุกสถานีมี 2 กล้องชื่อ <รหัสสถานี>-01 และ -02 (ตรวจกับทุกสถานีแล้ว)
        // ภาพเป็นเฟรมล่าสุดของกล้อง ดึงผ่าน api/metropolitan-media.php · สถานีที่ทะเบียนบอกว่าออฟไลน์เป็นหมุดลิงก์ไปต้นทาง
        foreach (json_decode($body, true)['features'] ?? [] as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? [];
            $code = (string) ($a['CODE'] ?? '');
            if (!preg_match('/^[A-Z]{2,5}\d{1,3}$/', $code) || !empty($a['DELETED_AT']) || empty($a['IS_ACTIVE'])) continue;   // ข้ามสถานีทดสอบ/ที่ลบแล้ว
            $name = trim((string) ($a['NAME'] ?? '')) ?: $code;
            $online = (int) ($a['STATUS'] ?? 0) !== 0;
            $site = trim(trim((string) ($a['AGENCY'] ?? '')).' · '.trim((string) ($a['BASIN'] ?? '')), ' ·');
            foreach ([1, 2] as $n) {
                $frame = sprintf('%s-%02d', $code, $n);
                $cameras[] = ['id'=>'ddpm-'.$frame,'provider'=>$provider,'name'=>$name.' · กล้อง '.$n,'code'=>$frame,'site'=>$site,
                    'province'=>trim((string) ($a['PROV_NAME'] ?? '')),'lat'=>$g['y'] ?? 0,'lng'=>$g['x'] ?? 0,
                    'snapshotUrl'=>$online ? 'https://cctv.disaster.go.th/api/webrtc/public-frame.jpeg?src='.$frame : '',
                    'sourceUrl'=>'https://cctv.disaster.go.th/stations/'.$code] + ($online ? [] : ['offline'=>true]);
            }
        }
    } elseif ($provider === 'bmatraffic' && preg_match('/var locations\s*=\s*\[(.*?)\];/s', $body, $m)) {
        // กล้องจราจร กทม.: หน้าแรกของ BMA Traffic ฝังรายการกล้องพร้อมพิกัด [id, ชื่อ, ชื่ออังกฤษ, ชื่อแยก, ทิศ, lat, lng, (ที่อยู่ภายใน — ไม่เก็บ), ไอคอน]
        preg_match_all("/\['(\d+)','([^']*)','([^']*)','([^']*)','([^']*)',([\d.]+),([\d.]+),'[^']*','([^']*)'\]/u", $m[1], $rows, PREG_SET_ORDER);
        $tidy = fn(string $v): string => trim(preg_replace('/\s+/u', ' ', $v));
        foreach ($rows as $row) {
            // ชื่อ = จุดติดตั้ง (ตัดรหัสกล้องนำหน้าออก) · ช่องที่ 4 ของต้นทางเป็นชื่อเดียวกันหรือทิศที่กล้องหัน
            $label = $tidy($row[2]);
            $code = preg_match('/^([A-Z0-9]+(?:-[A-Z0-9]+){1,3})\s/u', $label, $c) ? $c[1] : 'BMA'.$row[1];
            $place = $tidy(preg_replace('/^[A-Z0-9]+(?:-[A-Z0-9]+){1,3}\s+/u', '', $label));
            $view = $tidy($row[4]);
            if ($place === '' || $place === '-') { $place = $view !== '' && $view !== '-' ? $view : 'กล้องจราจร กทม. '.$row[1]; $view = ''; }
            $cameras[] = ['id'=>'bmatraffic-'.$row[1],'provider'=>$provider,'name'=>$place,'code'=>$code,
                'site'=>($row[8] === 'pin_camera_flood.png' ? 'จุดเฝ้าระวังน้ำท่วม' : 'กล้องจราจร').($view !== '' && $view !== '-' && $view !== $place ? ' · '.$view : ''),
                'province'=>'กรุงเทพมหานคร','lat'=>$row[6],'lng'=>$row[7],
                'snapshotUrl'=>'http://www.bmatraffic.com/show.aspx?image='.$row[1],'sourceUrl'=>'http://www.bmatraffic.com/'];
        }
    } elseif ($provider === 'saensuk') {
        // เทศบาลเมืองแสนสุข: ทะเบียน JSON · ที่อยู่สตรีม (HLS) ออกใหม่ทุกครั้งที่ขอ จึงให้เบราว์เซอร์ถามตัวออกที่อยู่ของต้นทางตอนกดดูสด (hlsResolve)
        foreach (json_decode($body, true) ?? [] as $row) {
            $id = (string) ($row['id'] ?? ''); $cust = (string) ($row['customerCode'] ?? ''); $dev = (string) ($row['deviceCode'] ?? '');
            if (!preg_match('/^[A-Za-z0-9-]{1,24}$/', $id) || !preg_match('/^[A-Za-z0-9]{4,16}$/', $cust) || !preg_match('/^[A-Za-z0-9]{4,16}$/', $dev)) continue;
            $zone = trim(str_replace('_', ' ', preg_replace('/^BangSaen_Road01_?/', '', (string) ($row['zone'] ?? ''))));
            $cameras[] = ['id'=>'saensuk-'.$id,'provider'=>$provider,'name'=>'ถนนบางแสนสาย 1'.($zone !== '' ? ' · '.$zone : '').' ('.$id.')','code'=>$id,'site'=>'เทศบาลเมืองแสนสุข','province'=>'ชลบุรี',
                'lat'=>$row['lat'] ?? 0,'lng'=>$row['lng'] ?? 0,
                'hlsResolve'=>'https://gg89f6g289.execute-api.ap-southeast-1.amazonaws.com/stream/hls-url/'.$cust.'-'.$dev,'sourceUrl'=>'https://saensuk-cctv.localth.ai/']
                + (empty($row['signal_status']) ? ['offline'=>true] : []);
        }
    } elseif ($provider === 'huahin') {
        // เทศบาลเมืองหัวหิน: ทะเบียนฝังอยู่ในหน้าเว็บ (Next.js) · ปลายทางสตรีมของต้นทางอยู่ใต้ /api/ ซึ่ง robots.txt ไม่ให้ดึง — เป็นหมุดลิงก์ไปต้นทาง
        $text = str_replace(['\\"', '\\/'], ['"', '/'], $body);
        preg_match_all('/\{"id":"([A-Za-z0-9_-]{1,24})","name":"[^"]*","description":"([^"]*)","lat":([\d.]+),"lng":([\d.]+)/u', $text, $rows, PREG_SET_ORDER);
        $seen = [];
        foreach ($rows as $row) {
            if (isset($seen[$row[1]])) continue;
            $seen[$row[1]] = true;
            $cameras[] = ['id'=>'huahin-'.$row[1],'provider'=>$provider,'name'=>trim($row[2]) !== '' ? trim($row[2]) : $row[1],'code'=>$row[1],'site'=>'เทศบาลเมืองหัวหิน · กล้องจราจร',
                'province'=>'ประจวบคีรีขันธ์','lat'=>$row[3],'lng'=>$row[4],'sourceUrl'=>'https://traffic.itac-huahincity.com/'];
        }
    } elseif ($provider === 'nan') {
        // เมืองน่าน (Smart City Nan / CDDP): ทะเบียนพร้อมพิกัด · streamUrl มีเฉพาะตอนต้นทางเปิดสตรีม — ไม่มีก็เป็นหมุดลิงก์ไปต้นทาง
        foreach (json_decode($body, true) ?? [] as $row) {
            $id = (string) ($row['id'] ?? '');
            if (!preg_match('/^[a-f0-9-]{8,40}$/', $id)) continue;
            $stream = (string) ($row['streamUrl'] ?? '');
            $cameras[] = ['id'=>'nan-'.substr($id, 0, 8),'provider'=>$provider,'name'=>trim((string) ($row['cctvName'] ?? '')) ?: 'กล้องเมืองน่าน','code'=>strtoupper(substr($id, 0, 8)),
                'site'=>'เทศบาลเมืองน่าน · CDDP Smart City','province'=>'น่าน','lat'=>$row['lat'] ?? 0,'lng'=>$row['lng'] ?? 0,
                'hlsUrl'=>preg_match('#^https://[A-Za-z0-9.-]+(:\d+)?/[^\s"<>]+\.m3u8(\?[^\s"<>]*)?$#', $stream) ? $stream : '','sourceUrl'=>'https://yotathai-nan.web.app/'];
        }
    } elseif ($provider === 'loei') {
        // เทศบาลเมืองเลย: ทะเบียนตำแหน่งกล้องบน ArcGIS Online ของเทศบาล — ไม่มีภาพสดสาธารณะ เป็นหมุดลิงก์ไปหน้าของเทศบาล
        foreach (json_decode($body, true)['features'] ?? [] as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? [];
            $code = (string) ($a['camera_ID'] ?? '');
            if (!preg_match('/^[A-Za-z0-9_-]{1,24}$/', $code)) continue;
            $cameras[] = ['id'=>'loei-'.$code,'provider'=>$provider,'name'=>trim((string) ($a['Location'] ?? '')) ?: $code,'code'=>$code,'site'=>'เทศบาลเมืองเลย','province'=>'เลย',
                'lat'=>$g['y'] ?? 0,'lng'=>$g['x'] ?? 0,'sourceUrl'=>'https://www.loeicity.go.th/public/'];
        }
    } elseif ($provider === 'gistda') {
        // สถานีเรดาร์ชายฝั่งของ GISTDA: ทะเบียน GeoJSON (มี BOM นำหน้า) · แต่ละสถานีมีหน้าเล่นภาพสด (video.js + HLS) ที่ฝังได้
        foreach (json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $body), true)['features'] ?? [] as $f) {
            $p = $f['properties'] ?? []; $g = $f['geometry']['coordinates'] ?? [];
            $code = (string) ($p['CODE'] ?? '');
            if (!preg_match('/^[A-Z0-9]{2,8}$/', $code) || !preg_match('#^//coastalradar\.gistda\.or\.th/cctvlive/\d{6,60}/live\.html$#', (string) ($p['CCTV'] ?? ''))) continue;
            $site = trim((string) ($p['SITE'] ?? ''));
            $cameras[] = ['id'=>'gistda-'.$code,'provider'=>$provider,'name'=>$site !== '' ? $site : 'สถานีเรดาร์ชายฝั่ง '.$code,'code'=>$code,
                'site'=>'สถานีเรดาร์ชายฝั่ง · กล้องดูสภาพทะเล','province'=>preg_match('/จ\.\s*([ก-๙]+)/u', $site, $m) ? $m[1] : '',
                'lat'=>$g[1] ?? 0,'lng'=>$g[0] ?? 0,'embedUrl'=>'https:'.$p['CCTV'],'sourceUrl'=>'https://coastalradar.gistda.or.th/app/map/router.php?page=cctv'];
        }
    } elseif ($provider === 'zoodio') {
        // ข้อมูลกล้องฝังอยู่ในหน้าเว็บ (Next.js) — ทุกกล้องอยู่ในสวนสัตว์เปิดเขาเขียว จึงใช้พิกัดของสวนสัตว์ (ไม่ใช่ตำแหน่งกล้องแต่ละตัว)
        $text = str_replace(['\\"', '\\/'], ['"', '/'], $body);
        preg_match_all('/\{"id":(\d+),"camera_name":"([^"]*)","camera_code":"([^"]*)","display_name":"([^"]*)","camera_preview_image":("[^"]*"|null)(.*?)"zoo":\{"id":\d+,"name":"([^"]*)"\}/s', $text, $rows, PREG_SET_ORDER);
        $zoos = ['สวนสัตว์เปิดเขาเขียว' => [13.2135, 101.0612, 'ชลบุรี']];
        foreach ($rows as $n => $row) {
            if (!isset($zoos[$row[7]])) continue;
            [$lat, $lng, $province] = $zoos[$row[7]];
            $hls = preg_match('#"stream_live_url":"(https://live-stream\.zoodio\.live/[^"]+)"#', $row[6], $m) ? $m[1]
                : (preg_match('#"(?:stream_fallback_url|streaming_not_available_link)":"(https://live-stream\.zoodio\.live/[^"]+)"#', $row[6], $m) ? $m[1] : '');
            $preview = trim($row[5], '"');
            // กล้องหลายตัวอยู่ที่เดียวกัน — เลื่อนหมุดเป็นวงเล็ก ๆ รอบจุดของสวนสัตว์ให้แตะแยกกันได้
            $angle = $n * 2.399963; $r = 0.0012 + 0.0004 * ($n % 3);
            $cameras[] = ['id'=>'zoodio-'.(int)$row[1],'provider'=>$provider,'name'=>trim($row[4]) !== '' ? trim($row[4]).' ('.$row[2].')' : $row[2],'code'=>'ZOO'.$row[3],
                'site'=>$row[7],'province'=>$province,'lat'=>$lat + $r * cos($angle),'lng'=>$lng + $r * sin($angle),
                'hlsUrl'=>preg_replace('/\?.*$/', '', $hls),'snapshotDirect'=>str_starts_with($preview, 'https://console.zoodio.live/assets/') ? $preview : '',
                'sourceUrl'=>'https://www.zoodio.live/th/live-streaming/'.(int)$row[1],'approx'=>true];
        }
    }
    return array_values(array_filter(array_map(function ($cam) {
        $cam['lat'] = (float)$cam['lat']; $cam['lng'] = (float)$cam['lng']; return $cam;
    }, $cameras), fn($cam)=>$cam['lat'] >= 5 && $cam['lat'] <= 21 && $cam['lng'] >= 97 && $cam['lng'] <= 106));
}
function metroDirectory(string $provider, bool $refresh = false): array {
    $cache = __DIR__.'/../cache/metro_cctv_'.$provider.'.json';
    $data = is_file($cache) ? json_decode(file_get_contents($cache), true) : null;
    if (!$data) {
        $seed = json_decode(file_get_contents(__DIR__.'/../config/metropolitan-cctv.json'), true);
        $data = ['timestamp'=>$seed['timestamp'], 'cameras'=>array_values(array_filter($seed['cameras'], fn($c)=>$c['provider']===$provider))];
    }
    if ($refresh) {
        $urls = ['floodbangkok'=>'https://floodbangkok.bangkok.go.th/bkk/dds/services/api/floods/v1/items/camera_profile?limit=-1',
            'pakkret'=>'https://www.thaiclouderp.com/CCTV_MONITOR/web/pakkred','rangsit'=>'https://cdp.rangsitcity.go.th/',
            'thaiwater'=>'https://api-v3.thaiwater.net/api/v1/thaiwater30/analyst/cctv',
            'nst'=>'https://nstcctv.nakhoncity.org/api/cameras/public','udon'=>'https://www.udoncity.go.th/frontend/web/cctv/api/cameras',
            'samui'=>'https://prj.smartsamui.com/samui_cctv/map.php','dohsite'=>'https://highwaytraffic.go.th/DOHWeb/Home.aspx',
            'zoodio'=>'https://www.zoodio.live/th/live-streaming',
            'gistda'=>'https://coastalradar.gistda.or.th/app/map/data/coastalradarsv9.geojson',
            'saensuk'=>'https://saensuk-cctv.localth.ai/camera-seansuk-data.json','huahin'=>'https://traffic.itac-huahincity.com/',
            'nan'=>'https://yotathainanapi-snp7czmb6q-as.a.run.app/api/all-streams',
            'loei'=>'https://services-ap1.arcgis.com/RrWFQb21BNhkHDg6/arcgis/rest/services/CCTV_LoeicityV2/FeatureServer/1/query?where=1%3D1&outFields=camera_ID,Location,Status&outSR=4326&f=json',
            'ddpm'=>'https://gis-web.disaster.go.th/arcgis/rest/services/CCTV/STATIONS_PROD/FeatureServer/0/query?where=1%3D1&outFields=CODE,NAME,AGENCY,BASIN,PROV_NAME,STATUS,IS_ACTIVE,DELETED_AT&outSR=4326&f=json',
            'bmatraffic'=>'http://www.bmatraffic.com/index.aspx'];
        if ($provider === 'youtube' || $provider === 'portal') { $body = ''; $cameras = metroWebcams($provider); }
        elseif ($provider === 'hatyai') { $body = ''; $cameras = metroHatyai($data['cameras'] ?? []); }
        elseif ($provider === 'egat') { $body = ''; $cameras = metroEgat(); }
        else { $body = metroFetch($urls[$provider], $provider === 'udon'); $cameras = $body !== null ? metroNormalize($provider, $body) : []; }
        // คลังข้อมูลน้ำแห่งชาติ: กล้องที่ชื่อเครื่องไม่ชี้ไป IP สาธารณะแล้ว (เลิกใช้/ออฟไลน์) ดึงภาพไม่ได้ — เก็บเป็นหมุดลิงก์ไปต้นทาง
        if ($provider === 'thaiwater') {
            foreach ($cameras as &$cam) {
                if ($cam['snapshotUrl'] !== '' && metroPublicTarget($cam['snapshotUrl']) === null) { $cam['snapshotUrl'] = ''; $cam['offline'] = true; }
            }
            unset($cam);
        }
        // กรมทางหลวง: คงชื่อจุดและที่อยู่สตรีมที่เติมไว้แล้วจากทะเบียนรอบก่อน
        if ($provider === 'dohsite' && $cameras) {
            $old = [];
            foreach ($data['cameras'] ?? [] as $cam) if (!empty($cam['enriched'])) $old[$cam['id']] = $cam;
            foreach ($cameras as &$cam) {
                if (isset($old[$cam['id']])) $cam = array_merge($cam, array_intersect_key($old[$cam['id']], array_flip(['name', 'site', 'province', 'hlsUrl', 'hlsAlt', 'enriched'])));
            }
            unset($cam);
        }
        if ($cameras) {
            $data = ['timestamp'=>date('c'),'cameras'=>$cameras];
            $tmp = tempnam(dirname($cache), 'metro_');
            if ($tmp !== false) { file_put_contents($tmp,json_encode($data,JSON_UNESCAPED_UNICODE)); rename($tmp,$cache); }
        } else { $data['refreshError'] = 'ดึงทะเบียนล่าสุดไม่ได้ แสดงพิกัดที่ตรวจสอบไว้'; }
    }
    $data['stale'] = time() - strtotime($data['timestamp']) > 3600;
    return $data;
}
/** ผู้ให้ทะเบียนกล้องทั้งหมดที่ระบบดึงพิกัดมาแสดงบนแผนที่ */
const METRO_PROVIDERS = ['floodbangkok', 'bmatraffic', 'pakkret', 'rangsit', 'thaiwater', 'ddpm', 'nst', 'udon', 'samui', 'hatyai', 'saensuk', 'huahin', 'nan', 'loei', 'egat', 'gistda', 'dohsite', 'zoodio', 'youtube', 'portal'];
/** ผู้ให้ทะเบียนที่ภาพนิ่ง/วิดีโอต้องดึงผ่าน api/metropolitan-media.php (ที่เหลือเบราว์เซอร์เปิดจากต้นทางเอง หรือเป็นลิงก์) */
const METRO_MEDIA_PROVIDERS = ['floodbangkok', 'bmatraffic', 'pakkret', 'rangsit', 'thaiwater', 'ddpm', 'hatyai', 'egat'];

/** กล้องสดบน YouTube และหมุดของศูนย์รวมกล้อง — รายการอยู่ใน config/webcams.json */
function metroWebcams(string $provider): array {
    $conf = json_decode((string) @file_get_contents(__DIR__.'/../config/webcams.json'), true) ?: [];
    $cameras = [];
    if ($provider === 'portal') {
        foreach ($conf['portals'] ?? [] as $p) {
            $url = (string) ($p['url'] ?? '');
            if (!preg_match('/^[a-z0-9-]{2,24}$/', (string) ($p['id'] ?? '')) || !preg_match('#^https?://[A-Za-z0-9.-]+(?::\d+)?(/[^\s"<>]*)?$#', $url)) continue;
            $cameras[] = ['id'=>'portal-'.$p['id'],'provider'=>'portal','name'=>(string) ($p['name'] ?? ''),'code'=>strtoupper($p['id']),'site'=>(string) ($p['site'] ?? ''),
                'province'=>(string) ($p['province'] ?? ''),'lat'=>(float) ($p['lat'] ?? 0),'lng'=>(float) ($p['lng'] ?? 0),'sourceUrl'=>$url,'approx'=>true]
                + (preg_match('#^https://[A-Za-z0-9.-]+/[^\s"<>]+\.m3u8$#', (string) ($p['hlsUrl'] ?? '')) ? ['hlsUrl'=>$p['hlsUrl']] : [])
                + (preg_match('#^https://[A-Za-z0-9.-]+/[^\s"<>]*$#', (string) ($p['embedUrl'] ?? '')) ? ['embedUrl'=>$p['embedUrl']] : []);
        }
        return $cameras;
    }
    foreach ($conf['youtube'] ?? [] as $channel) {
        $channelId = (string) ($channel['channelId'] ?? '');
        if (!preg_match('/^UC[A-Za-z0-9_-]{22}$/', $channelId)) continue;
        $xml = metroFetch('https://www.youtube.com/feeds/videos.xml?channel_id='.$channelId);
        if ($xml === null || !preg_match_all('/<entry\b[^>]*>(.*?)<\/entry>/su', $xml, $entries)) continue;
        foreach ($entries[1] as $n => $entry) {
            if (!preg_match('/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/', $entry, $v) || !preg_match('/<title>(.*?)<\/title>/su', $entry, $t)) continue;
            $title = trim(html_entity_decode($t[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            // เฉพาะวิดีโอที่ชื่อบอกว่าเป็นกล้องสด และมีชื่อย่านที่รู้พิกัด (พิกัดเป็นจุดกลางของย่าน)
            if (!preg_match('/🔴|live\s*cam|livecam|webcam|live camera|live stream/iu', $title)) continue;
            $place = null;
            foreach ($channel['places'] ?? [] as $p) {
                if (@preg_match('/'.str_replace('/', '\\/', (string) $p['match']).'/iu', $title) === 1) { $place = $p; break; }
            }
            if (!$place) continue;
            $angle = $n * 2.399963;
            $cameras[] = ['id'=>'youtube-'.$v[1],'provider'=>'youtube','name'=>trim(preg_replace('/\s*[|｜]\s*(Thailand.*|24\/7.*)$/iu', '', preg_replace('/^🔴\s*(LIVE\s*)?/u', '', $title))),
                'code'=>$v[1],'site'=>'YouTube · '.(string) ($channel['name'] ?? ''),'province'=>(string) ($channel['province'] ?? ''),
                'lat'=>(float) $place['lat'] + 0.0015 * cos($angle),'lng'=>(float) $place['lng'] + 0.0015 * sin($angle),
                'embedUrl'=>'https://www.youtube-nocookie.com/embed/'.$v[1].'?autoplay=1&mute=1&playsinline=1&rel=0',
                'snapshotDirect'=>'https://i.ytimg.com/vi/'.$v[1].'/hqdefault_live.jpg','sourceUrl'=>'https://www.youtube.com/watch?v='.$v[1],'approx'=>true];
        }
    }
    return $cameras;
}

/**
 * กรมทางหลวง: เติมชื่อจุดติดตั้งและที่อยู่สตรีมให้จุดที่ยังไม่มี ครั้งละไม่เกิน $max จุด
 * (ต้นทางให้ข้อมูลทีละจุดผ่านหน้าเว็บ — เรียกทีละชุดเล็ก ๆ ไม่ดึงทั้ง 200 จุดในคำขอเดียว) · คืน ['pending' => จำนวนที่เหลือ, 'done' => จำนวนที่เติมรอบนี้]
 */
function metroEnrichDoh(int $max = 8): array {
    $cache = __DIR__.'/../cache/metro_cctv_dohsite.json';
    $lock = fopen($cache.'.enrich', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return ['pending' => -1, 'done' => 0];   // มีคำขออื่นกำลังเติมอยู่
    $data = is_file($cache) ? json_decode((string) file_get_contents($cache), true) : null;
    $todo = [];
    foreach ($data['cameras'] ?? [] as $i => $cam) if (empty($cam['enriched']) && count($todo) < $max) $todo[$i] = (int) substr($cam['id'], 8);
    if (!$todo) { flock($lock, LOCK_UN); return ['pending' => 0, 'done' => 0]; }

    $base = 'https://highwaytraffic.go.th/DOHWeb/Home.aspx';
    $jar = tempnam(sys_get_temp_dir(), 'doh');
    $opt = [CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>15, CURLOPT_CONNECTTIMEOUT=>5, CURLOPT_FOLLOWLOCATION=>false, CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,
        CURLOPT_USERAGENT=>'WaterWatch/1.0 (public CCTV directory)', CURLOPT_COOKIEJAR=>$jar, CURLOPT_COOKIEFILE=>$jar];
    $ch = curl_init($base); curl_setopt_array($ch, $opt); curl_exec($ch); unset($ch);   // หน้าแรกออกคุกกี้ของเซสชันที่ปลายทางข้อมูลต้องใช้
    $mh = curl_multi_init(); $handles = [];
    foreach ($todo as $i => $siteId) foreach (['GetSiteInfo', 'GetCameraInfo'] as $method) {
        $ch = curl_init("$base/$method");
        curl_setopt_array($ch, $opt + [CURLOPT_POSTFIELDS=>json_encode(['siteID'=>$siteId]), CURLOPT_HTTPHEADER=>['Content-Type: application/json; charset=utf-8', "Referer: $base"]]);
        curl_multi_add_handle($mh, $ch); $handles["$i:$method"] = $ch;
    }
    do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);
    $done = 0;
    foreach ($todo as $i => $siteId) {
        $info = json_decode((string) curl_multi_getcontent($handles["$i:GetSiteInfo"]), true)['d'] ?? null;
        $camHtml = json_decode((string) curl_multi_getcontent($handles["$i:GetCameraInfo"]), true)['d'] ?? null;
        if (!is_array($info) && !is_string($camHtml)) continue;                    // ต้นทางไม่ตอบ — รอบหน้าลองใหม่
        $cam = &$data['cameras'][$i];
        if (is_array($info) && isset($info[3])) {
            $cell = fn(string $label) => preg_match('/'.$label.'<\/b><\/td><td[^>]*>(.*?)<\/td>/su', (string) $info[3], $m) ? trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')) : '';
            $name = $cell('ชื่อจุดติดตั้ง'); $detail = $cell('รายละเอียด');
            if ($name !== '') $cam['name'] = $name;
            if ($detail !== '') $cam['site'] = mb_substr(preg_replace('/\s+/u', ' ', $detail), 0, 120);
            if (preg_match('/จ\.\s*([ก-๙]+)/u', $name.' '.$detail, $m)) $cam['province'] = $m[1];
        }
        if (is_string($camHtml) && preg_match_all('#https://[A-Za-z0-9.-]+\.highwaytraffic\.go\.th/[A-Za-z0-9_./-]+?\.m3u8#', $camHtml, $m)) {
            $streams = array_values(array_unique($m[0]));
            $cam['hlsUrl'] = $streams[0];
            if (isset($streams[1])) $cam['hlsAlt'] = $streams[1];
        }
        $cam['enriched'] = true; $done++;
        unset($cam);
    }
    foreach ($handles as $ch) curl_multi_remove_handle($mh, $ch);
    curl_multi_close($mh);
    @unlink($jar);
    if ($done) {
        $mtime = filemtime($cache);
        file_put_contents($cache, json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
        @touch($cache, $mtime);                                                     // ไม่เลื่อนรอบดึงทะเบียนใหม่
    }
    flock($lock, LOCK_UN);
    return ['pending' => count(array_filter($data['cameras'], fn($c) => empty($c['enriched']))), 'done' => $done];
}
/**
 * กล้องเขื่อนของ กฟผ. (egatwater.egat.co.th): ต้นทางมีภาพนิ่งล่าสุดเขื่อนละไม่เกิน 4 ช่องที่ /assets/CCTV/images/<รหัสเขื่อน>/<1-4>.jpg ไม่มีทะเบียนพร้อมพิกัด
 * รายชื่อเขื่อนและที่ตั้งอยู่ใน config/webcams.json (egat) · ตรวจด้วย HEAD ว่าช่องไหนมีภาพ · หมุดอยู่ที่ตั้งเขื่อน (ไม่ใช่ตำแหน่งกล้อง)
 */
function metroEgat(): array {
    $dams = json_decode((string) @file_get_contents(__DIR__.'/../config/webcams.json'), true)['egat'] ?? [];
    $mh = curl_multi_init(); $handles = [];
    foreach ($dams as $dam) {
        if (!preg_match('/^[A-Z]{2,4}$/', (string) ($dam['id'] ?? ''))) continue;
        for ($n = 1; $n <= 4; $n++) {
            $ch = curl_init('https://egatwater.egat.co.th/assets/CCTV/images/'.$dam['id'].'/'.$n.'.jpg');
            curl_setopt_array($ch, [CURLOPT_NOBODY=>true, CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>12, CURLOPT_CONNECTTIMEOUT=>5, CURLOPT_FOLLOWLOCATION=>false,
                CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS, CURLOPT_FILETIME=>true, CURLOPT_USERAGENT=>'WaterWatch/1.0 (public CCTV directory)']);
            curl_multi_add_handle($mh, $ch); $handles[$dam['id'].'-'.$n] = $ch;
        }
    }
    do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);
    $cameras = [];
    foreach ($dams as $dam) {
        $slots = [];
        for ($n = 1; $n <= 4; $n++) {
            $ch = $handles[($dam['id'] ?? '').'-'.$n] ?? null;
            if (!$ch) continue;
            // ภาพที่ต้นทางไม่ได้เปลี่ยนเกิน 1 วัน = กล้องช่องนั้นไม่ส่งภาพแล้ว
            if (curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && ($t = curl_getinfo($ch, CURLINFO_FILETIME)) > 0 && time() - $t < 86400) $slots[] = $n;
            curl_multi_remove_handle($mh, $ch);
        }
        foreach ($slots as $k => $n) {
            // หลายกล้องอยู่ที่เดียวกัน — เลื่อนหมุดเป็นวงเล็ก ๆ รอบที่ตั้งเขื่อนให้แตะแยกกันได้
            $angle = $k * 1.5708;
            $cameras[] = ['id'=>'egat-'.$dam['id'].'-'.$n,'provider'=>'egat','name'=>(string) $dam['name'].' · กล้อง '.$n,'code'=>$dam['id'].$n,'site'=>'กฟผ. · ภาพระดับน้ำและการระบายของเขื่อน',
                'province'=>(string) ($dam['province'] ?? ''),'lat'=>(float) $dam['lat'] + 0.0012 * cos($angle),'lng'=>(float) $dam['lng'] + 0.0012 * sin($angle),
                'snapshotUrl'=>'https://egatwater.egat.co.th/assets/CCTV/images/'.$dam['id'].'/'.$n.'.jpg','sourceUrl'=>'https://egatwater.egat.co.th/RealTimeCCTV','approx'=>true];
        }
    }
    curl_multi_close($mh);
    return $cameras;
}
/**
 * กล้องเฝ้าระวังน้ำท่วมหาดใหญ่ (Hatyai City Climate — สัญญาอนุญาต CC BY-SA 3.0): รายการกล้องมีชื่อและเวลาภาพล่าสุด ส่วนพิกัดอยู่ในข้อมูลรายกล้อง
 * จึงขอรายกล้องเฉพาะตัวที่ยังไม่รู้พิกัด ($known = กล้องจากทะเบียนรอบก่อน) · กล้องที่ภาพล่าสุดเก่ากว่า 1 วันเป็นหมุดลิงก์ไปต้นทาง
 */
function metroHatyai(array $known = []): array {
    $base = 'https://hatyaicityclimate.org';
    $list = json_decode((string) metroFetch($base.'/api/flood/cam/*/basin'), true)['items'] ?? null;
    if (!is_array($list)) return [];
    $where = [];
    foreach ($known as $cam) $where[$cam['id']] = [$cam['lat'], $cam['lng']];
    $rows = []; $todo = [];
    foreach ($list as $row) {
        $id = (int) ($row['cameraId'] ?? 0); $name = (string) ($row['name'] ?? ''); $title = trim((string) ($row['title'] ?? ''));
        // ข้ามรายการที่ไม่ใช่กล้อง (ภาพเรดาร์ ดาวเทียม แผนที่อากาศ ภาพจากเครือข่าย)
        if ($id < 1 || empty($row['enable']) || !preg_match('/^[a-z0-9]{2,32}$/', $name) || preg_match('/เรดาร์|ดาวเทียม|แผนที่อากาศ|เครือข่าย/u', $title)) continue;
        $rows[$id] = $row;
        if (!isset($where['hatyai-'.$id])) $todo[] = $id;
    }
    foreach (array_chunk($todo, 6) as $chunk) {
        $mh = curl_multi_init(); $handles = [];
        foreach ($chunk as $id) {
            $ch = curl_init($base.'/api/flood/cam/'.$id);
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>12, CURLOPT_CONNECTTIMEOUT=>5, CURLOPT_FOLLOWLOCATION=>false, CURLOPT_ENCODING=>'',
                CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS, CURLOPT_USERAGENT=>'WaterWatch/1.0 (public CCTV directory)']);
            curl_multi_add_handle($mh, $ch); $handles[$id] = $ch;
        }
        do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);
        foreach ($handles as $id => $ch) {
            $loc = (string) (json_decode((string) curl_multi_getcontent($ch), true)['location'] ?? '');
            if (preg_match('/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)\s*$/', $loc, $m)) $where['hatyai-'.$id] = [(float) $m[1], (float) $m[2]];
            curl_multi_remove_handle($mh, $ch);
        }
        curl_multi_close($mh);
    }
    $cameras = [];
    foreach ($rows as $id => $row) {
        if (!isset($where['hatyai-'.$id])) continue;                       // ต้นทางไม่ระบุพิกัด — ไม่เดาตำแหน่ง
        $at = strtotime((string) ($row['atDate'] ?? ''));
        $live = $at && time() - $at < 86400;
        $sponsor = trim((string) ($row['sponsorName'] ?? ''));
        $cameras[] = ['id'=>'hatyai-'.$id,'provider'=>'hatyai','name'=>trim((string) $row['title']) ?: $row['name'],'code'=>strtoupper($row['name']),
            'site'=>'เฝ้าระวังน้ำท่วมหาดใหญ่'.($sponsor !== '' ? ' · '.$sponsor : ''),'province'=>'สงขลา','lat'=>$where['hatyai-'.$id][0],'lng'=>$where['hatyai-'.$id][1],
            'snapshotUrl'=>$live ? $base.'/floodphoto/last/'.$row['name'].'.jpg' : '','sourceUrl'=>$base.'/app/cctv'] + ($live ? [] : ['offline'=>true]);
    }
    return array_values(array_filter($cameras, fn($cam)=>$cam['lat'] >= 5 && $cam['lat'] <= 21 && $cam['lng'] >= 97 && $cam['lng'] <= 106));
}
/**
 * กล้องจราจร กทม.: ระบบต้นทางส่งภาพให้ตาม "กล้องที่เซสชันนั้นเลือกไว้" (หน้า PlayVideo) ไม่ใช่ตามหมายเลขใน URL ของภาพ
 * จึงใช้เซสชันแยกต่อกล้อง เก็บไว้ใช้ซ้ำ 10 นาที (ขอเซสชันด้วย HEAD หน้าแรก — ไม่โหลดตัวหน้า) · คืนข้อมูลภาพ JPEG หรือ null
 */
function metroBmaTrafficFrame(int $id): ?string {
    if ($id < 1) return null;
    $base = 'http://www.bmatraffic.com';
    $file = __DIR__.'/../cache/metro_bma_'.$id.'.sess';
    $get = function (string $url, array $extra = []) {
        $ch = curl_init($url);
        curl_setopt_array($ch, $extra + [CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>10, CURLOPT_CONNECTTIMEOUT=>4, CURLOPT_FOLLOWLOCATION=>false,
            CURLOPT_PROTOCOLS=>CURLPROTO_HTTP, CURLOPT_USERAGENT=>'Mozilla/5.0 WaterWatch']);
        $body = curl_exec($ch); $status = curl_getinfo($ch, CURLINFO_HTTP_CODE); unset($ch);
        return $status === 200 && is_string($body) ? $body : null;
    };
    $open = function () use ($get, $base, $id, $file): ?string {
        $head = $get($base.'/index.aspx', [CURLOPT_NOBODY=>true, CURLOPT_HEADER=>true]);
        if ($head === null || !preg_match('/^Set-Cookie:\s*ASP\.NET_SessionId=([a-z0-9]{16,40})/mi', $head, $m)) return null;
        if ($get($base.'/PlayVideo.aspx?ID='.$id, [CURLOPT_COOKIE=>'ASP.NET_SessionId='.$m[1], CURLOPT_REFERER=>$base.'/index.aspx']) === null) return null;
        @file_put_contents($file, $m[1], LOCK_EX);
        return $m[1];
    };
    $session = is_file($file) && time() - filemtime($file) < 600 ? trim((string) @file_get_contents($file)) : '';
    $reused = (bool) preg_match('/^[a-z0-9]{16,40}$/', $session);
    if (!$reused && ($session = (string) $open()) === '') return null;
    for ($try = 0; $try < 2; $try++) {
        $bytes = $get($base.'/show.aspx?image='.$id.'&&time='.round(microtime(true) * 1000),
            [CURLOPT_COOKIE=>'ASP.NET_SessionId='.$session, CURLOPT_REFERER=>$base.'/PlayVideo.aspx?ID='.$id]);
        // เซสชันหมดอายุ ต้นทางส่งภาพว่าง (PNG เล็ก) หรือไม่ส่งอะไร — ขอเซสชันใหม่แล้วลองอีกครั้ง
        if (is_string($bytes) && strlen($bytes) > 2500 && str_starts_with($bytes, "\xFF\xD8")) return $bytes;
        if (!$reused || $try === 1 || ($session = (string) $open()) === '') break;
    }
    @unlink($file);
    return null;
}
/**
 * ทะเบียนที่เก่ากว่า 6 ชั่วโมง (หรือยังไม่เคยดึง) ให้ดึงใหม่เอง — รอบละ 1 แหล่ง และไม่ถี่กว่า 10 นาทีต่อแหล่ง
 * (เดิมทะเบียนถูกดึงใหม่เฉพาะตอนมีคนเปิดหน้าแผนที่รุ่นเก่า)
 */
function metroAutoRefresh(string $provider): bool {
    $cache = __DIR__.'/../cache/metro_cctv_'.$provider.'.json';
    $mark = $cache.'.try';
    if (is_file($cache) && time() - filemtime($cache) < 6 * 3600) return false;
    if (is_file($mark) && time() - filemtime($mark) < 600) return false;
    @touch($mark);
    return true;
}
/**
 * ตรวจ URL ของภาพกล้องที่มาจากทะเบียนภายนอก: ต้องเป็น http/https และชื่อเครื่องต้องชี้ไป IP สาธารณะเท่านั้น
 * (กันทะเบียนต้นทางถูกแก้ให้ชี้เข้าเครือข่ายภายในของเซิร์ฟเวอร์เรา) — คืน [host, port, ip] หรือ null
 */
function metroPublicTarget(string $url): ?array {
    $p = parse_url($url);
    $scheme = strtolower((string) ($p['scheme'] ?? ''));
    $host = strtolower((string) ($p['host'] ?? ''));
    if (!in_array($scheme, ['http', 'https'], true) || $host === '' || isset($p['user']) || isset($p['pass'])) return null;
    $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
    if (!$ips) return null;
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return null;
    }
    return [$host, (int) ($p['port'] ?? ($scheme === 'https' ? 443 : 80)), $ips[0]];
}
