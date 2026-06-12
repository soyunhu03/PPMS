import { db, auth } from '../config/firebase.js';
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';

export const renderNotifications = () => `
  <div id="modal-notif" class="modal-overlay hidden">
    <div class="modal-content" style="width:450px; padding:0; overflow:hidden;">
      <div style="background:var(--primary); padding:20px; display:flex; justify-content:space-between; align-items:center; color:white;">
        <h3 style="margin:0; font-weight:900;"><i class="fa-solid fa-bell"></i> 알림 센터</h3>
        <button class="close-modal" style="color:white; background:none; border:none; font-size:1.2rem; cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div id="notif-list" style="padding:20px; max-height:400px; overflow-y:auto; background:var(--bg);"></div>
    </div>
  </div>
`;

export const initNotifications = () => {
  if (!auth.currentUser) return;
  const q = query(collection(db, "notifications"), where("targetUuid", "==", window.currentUUID));
  
  onSnapshot(q, (snapshot) => {
    const list = document.getElementById('notif-list');
    if (!list) return;
    if (snapshot.empty) { list.innerHTML = '<div style="text-align:center;color:#999;padding:20px;"><i class="fa-regular fa-bell-slash" style="font-size:2rem;margin-bottom:10px;display:block;"></i>알림 없음</div>'; return; }

    list.innerHTML = '';
    snapshot.forEach((d) => {
      const data = d.data();
      const item = document.createElement('div');
      item.style = "background:white; padding:15px; border-radius:12px; margin-bottom:10px; box-shadow:0 2px 5px rgba(0,0,0,0.05); border-left:4px solid #FFC107;";
      item.innerHTML = `
        <div style="font-weight:bold; color:#333; margin-bottom:4px;">${data.title}</div>
        <div style="font-size:0.85rem; color:#666;">${data.message}</div>
        ${data.type === 'transfer' ? `<div style="margin-top:10px; display:flex; gap:5px;"><button class="btn btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="window.acceptTransfer('${d.id}', '${data.propId}')">수락</button><button class="btn" style="padding:6px 12px; font-size:0.8rem; background:#eee;" onclick="window.deleteNotif('${d.id}')">거절</button></div>` : `<button class="btn" style="padding:5px 10px; font-size:0.75rem; background:#fff0f0; color:red; margin-top:5px;" onclick="window.deleteNotif('${d.id}')">확인(삭제)</button>`}
      `;
      list.appendChild(item);
    });
  });

  window.acceptTransfer = async (nid, pid) => {
      updateProgressLog("위임", "권한 이전 중...", "secure", 50);
      try {
          await updateDoc(doc(db, "properties", pid), { ownerUuid: window.currentUUID, ownerName: window.currentUsername });
          await deleteDoc(doc(db, "notifications", nid));
          finishLog("위임", "수락 완료", "success"); window.loadData(); document.getElementById('modal-notif').classList.add('hidden');
      } catch(e) {
        showErrorCard("위임", "ERR", escapeHtml(e.message));
      }
  };
  window.deleteNotif = async (nid) => { await deleteDoc(doc(db, "notifications", nid)); };
};