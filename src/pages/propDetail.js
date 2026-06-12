import { db } from '../config/firebase.js';
import { doc, getDoc, collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { finishLog, updateProgressLog, showErrorCard, escapeHtml } from '../utils/logger.js';

export const renderPropDetail = (id) => `
  <div style="padding:20px;">
    <button onclick="window.location.hash='#home'" class="btn">← 뒤로</button>
    <div id="prop-detail" style="margin-top:18px;"></div>
  </div>
`;

export const initPropDetail = async (id) => {
  const el = document.getElementById('prop-detail');
  if(!el) return;
  updateProgressLog('상세','데이터 불러오는 중...','info',30);
  try{
    const snap = await getDoc(doc(db, 'properties', id));
    if(!snap.exists()) return showErrorCard('상세','PROP_NOT_FOUND','해당 사유지를 찾을 수 없습니다.');
    const p = snap.data();
    const make = p.createdAt ? p.createdAt.toDate().toLocaleString() : '정보 없음';
    const edit = p.updatedAt ? p.updatedAt.toDate().toLocaleString() : '정보 없음';
    const img = p.imageUrl && p.imageUrl !== 'none' ? `<img src="${p.imageUrl}" style="max-width:100%; border-radius:12px; margin-bottom:12px;">` : '';

    // 로그 히스토리 로드 (있을 경우)
    let logsHtml = '<div style="color:#9ca3af; font-size:13px;">로그 기록이 없습니다.</div>';
    try{
      const logsRef = collection(db, 'propLogs');
      const q = query(logsRef, where('propId', '==', id));
      const logSnap = await getDocs(q);
      if(!logSnap.empty){
        const items = [];
        logSnap.forEach(d=>{
          const ld = d.data();
          const ts = ld.createdAt && ld.createdAt.toDate ? ld.createdAt.toDate().toLocaleString() : '';
          items.push(`<div style="padding:8px 10px; border-radius:8px; background:#f9fafb; margin-bottom:6px;">
            <div style="font-size:12px; color:#6b7280;">${ts}</div>
            <div style="font-size:13px; color:#111827;">${ld.message || ''}</div>
          </div>`);
        });
        
        // 클라이언트 측에서 정렬
        items.sort((a, b) => {
          const timeA = a.match(/(\d{4}\/\d{1,2}\/\d{1,2})/)?.[1] || '';
          const timeB = b.match(/(\d{4}\/\d{1,2}\/\d{1,2})/)?.[1] || '';
          return timeB.localeCompare(timeA); // 내림차순
        });
        
        logsHtml = items.join('');
      }
    } catch(e){
      console.warn('로그 로드 실패:', e);
    }
    el.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:18px;">
        <div style="flex:1; min-width:0;">
          ${img}
          <h2 style="margin:0 0 8px 0;">${p.name || '이름 없음'}</h2>
          <div style="color:#6b7280; margin-bottom:12px;">타입: ${p.type || '기타'} &nbsp; / &nbsp; 소유자: ${p.ownerName || ''}</div>
          <div style="font-family:monospace; color:#718096; margin-bottom:12px;">Z: ${p.coords?.sz ?? '?'} ~ ${p.coords?.ez ?? '?'} &nbsp; / &nbsp; Y: ${p.coords?.sy ?? '?'} ~ ${p.coords?.ey ?? '?'} &nbsp; / &nbsp; X: ${p.coords?.sx ?? '?'} ~ ${p.coords?.ex ?? '?'}</div>
          <div style="background:#f8fafc; padding:12px; border-radius:8px; white-space:pre-wrap;">${p.desc || '설명 없음'}</div>
        </div>
        <aside style="display:flex; flex-direction:column; gap:12px;">
          <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid var(--border); display:flex; flex-wrap:wrap; gap:10px;">
            <div style="flex:1; min-width:140px;">
              <div style="font-weight:700; color:#333; margin-bottom:4px;">등록일</div>
              <div style="color:#6b7280; font-size:13px;">${make}</div>
            </div>
            <div style="flex:1; min-width:140px;">
              <div style="font-weight:700; color:#333; margin-bottom:4px;">마지막 수정</div>
              <div style="color:#6b7280; font-size:13px;">${edit}</div>
            </div>
          </div>
          <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid var(--border); max-height:260px; overflow:auto;">
            <div style="font-weight:700; color:#111827; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
              <span>로그 히스토리</span>
              <span style="font-size:11px; color:#9ca3af;">최신순</span>
            </div>
            <div>${logsHtml}</div>
          </div>
        </aside>
      </div>
    `;
    finishLog('상세','로드 완료','success');
  } catch(e) { showErrorCard('상세','ERR', escapeHtml(e.message)); }
};
