import { db } from '../config/firebase.js';
import { collection, query, where, onSnapshot, orderBy, doc, updateDoc } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

export const renderNotifModal = () => `
  <div id="modal-notif" class="modal-overlay hidden">
    <div class="modal-content">
      <div class="modal-header">
        <h2>알림 센터</h2>
        <button class="close-modal"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div id="notif-list" style="padding:20px; text-align:center; color:#999;">
        표시할 알림이 없습니다.
      </div>
    </div>
  </div>
`;

let unsubscribe = null;

export const initNotifModal = () => {
  const auth = getAuth();
  const modal = document.getElementById('modal-notif');
  const notifList = document.getElementById('notif-list');
  const closeBtn = modal?.querySelector('.close-modal');
  
  if (!modal || !notifList) return;
  
  // Close button handler
  closeBtn?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });
  
  // Click outside to close
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.classList.add('hidden');
    }
  });
  
  // Real-time notifications listener
  const setupNotificationsListener = (userId) => {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    
    const notifQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      where('read', '==', false),
      orderBy('createdAt', 'desc')
    );
    
    unsubscribe = onSnapshot(notifQuery, (snapshot) => {
      if (snapshot.empty) {
        notifList.innerHTML = '<p style="padding:20px; text-align:center; color:#999;">표시할 알림이 없습니다.</p>';
        return;
      }
      
      const notifications = [];
      snapshot.forEach((doc) => {
        notifications.push({ id: doc.id, ...doc.data() });
      });
      
      renderNotifications(notifications, notifList);
    }, (error) => {
      console.error('알림 실시간 업데이트 오류:', error);
      notifList.innerHTML = '<p style="padding:20px; text-align:center; color:#e74c3c;">알림을 불러오는 중 오류가 발생했습니다.</p>';
    });
  };
  
  // Render notifications list
  const renderNotifications = (notifications, container) => {
    if (notifications.length === 0) {
      container.innerHTML = '<p style="padding:20px; text-align:center; color:#999;">표시할 알림이 없습니다.</p>';
      return;
    }
    
    container.innerHTML = notifications.map(notif => `
      <div class="notification-item ${notif.read ? 'read' : 'unread'}" data-id="${notif.id}" style="
        padding: 15px;
        border-bottom: 1px solid #eee;
        cursor: pointer;
        transition: background 0.2s;
        ${notif.read ? '' : 'background: #f0f8ff; border-left: 3px solid #3498db;'}
      ">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <h4 style="margin:0 0 5px 0; font-size:14px;">${notif.title || '알림'}</h4>
          <span style="font-size:11px; color:#999;">${formatDate(notif.createdAt)}</span>
        </div>
        <p style="margin:0; font-size:13px; color:#666;">${notif.message || ''}</p>
      </div>
    `).join('');
    
    // Add click handlers to mark as read
    container.querySelectorAll('.notification-item').forEach(item => {
      item.addEventListener('click', async () => {
        const notifId = item.dataset.id;
        try {
          await updateDoc(doc(db, 'notifications', notifId), { read: true });
          item.style.background = '';
          item.style.borderLeft = '';
          item.classList.add('read');
          item.classList.remove('unread');
        } catch (err) {
          console.error('알림 읽음 처리 오류:', err);
        }
      });
    });
  };
  
  // Format date helper
  const formatDate = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}분 전`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}시간 전`;
    return `${date.getMonth() + 1}월 ${date.getDate()}일`;
  };
  
  // Listen for auth state changes
  auth.onAuthStateChanged((user) => {
    if (user) {
      setupNotificationsListener(user.uid);
    } else {
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      notifList.innerHTML = '<p style="padding:20px; text-align:center; color:#999;">로그인 후 알림을 확인할 수 있습니다.</p>';
    }
  });
};

// Cleanup function for when modal is destroyed
export const cleanupNotifModal = () => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
};