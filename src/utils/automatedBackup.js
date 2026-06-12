/**
 * Automated Backup System
 * Creates automated backups every hour
 */

import { db } from '../config/firebase.js';
import { collection, getDocs, Timestamp } from 'firebase/firestore';
import { finishLog, showErrorCard, escapeHtml } from './logger.js';
import { createWorkbook, addSheetFromJson, writeFile } from './excelHelper.js';

let backupInterval = null;
const BACKUP_INTERVAL = 60 * 60 * 1000; // 1 hour

/**
 * Initialize automated backup system
 */
export const initAutomatedBackup = () => {
  // Don't run on localhost
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    console.log('[AutoBackup] Skipped on localhost');
    return;
  }
  
  // Start backup interval
  startBackupInterval();
  
  // Create initial backup
  setTimeout(() => {
    createBackup();
  }, 5000); // Wait 5 seconds after startup
  
  console.log('[AutoBackup] Initialized - backups every hour');
};

/**
 * Start backup interval
 */
const startBackupInterval = () => {
  if (backupInterval) {
    clearInterval(backupInterval);
  }
  
  backupInterval = setInterval(() => {
    createBackup();
  }, BACKUP_INTERVAL);
};

/**
 * Stop backup interval
 */
export const stopAutomatedBackup = () => {
  if (backupInterval) {
    clearInterval(backupInterval);
    backupInterval = null;
  }
};

/**
 * Create backup (with permission handling)
 */
export const createBackup = async (manual = false) => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupId = `backup_${timestamp}`;
    
    if (manual) {
      finishLog('백업', '데이터 백업 시작...', 'info');
    }
    
    // Fetch collections with error handling for each
    const collections = {
      users: [],
      properties: [],
      announcements: [],
      settings: [],
      systemLogs: []
    };
    
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      collections.users = usersSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('[AutoBackup] Users collection failed:', e.message);
    }
    
    try {
      const propsSnap = await getDocs(collection(db, 'properties'));
      collections.properties = propsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('[AutoBackup] Properties collection failed:', e.message);
    }
    
    try {
      const announcementsSnap = await getDocs(collection(db, 'announcements'));
      collections.announcements = announcementsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('[AutoBackup] Announcements collection failed:', e.message);
    }
    
    try {
      const termsSnap = await getDocs(collection(db, 'settings'));
      collections.settings = termsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('[AutoBackup] Settings collection failed:', e.message);
    }
    
    // Skip systemLogs if permission denied
    try {
      const logsSnap = await getDocs(collection(db, 'systemLogs'));
      collections.systemLogs = logsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.warn('[AutoBackup] SystemLogs collection skipped (permission or not exists)');
    }
    
    // Prepare backup data
    const backup = {
      metadata: {
        id: backupId,
        createdAt: new Date().toISOString(),
        type: manual ? 'manual' : 'auto',
        version: '1.0'
      },
      collections
    };
    
    // Store in localStorage for quick access
    const backups = JSON.parse(localStorage.getItem('ppms_backups') || '[]');
    backups.push({
      id: backupId,
      createdAt: new Date().toISOString(),
      type: manual ? 'manual' : 'auto',
      size: JSON.stringify(backup).length
    });
    
    // Keep only last 24 backups
    while (backups.length > 24) {
      backups.shift();
    }
    
    localStorage.setItem('ppms_backups', JSON.stringify(backups));
    localStorage.setItem('ppms_backup_' + backupId, JSON.stringify(backup));
    
    if (manual) {
      finishLog('백업', `백업 완료: ${backupId}`, 'success');
    } else {
      console.log('[AutoBackup] Auto backup completed:', backupId);
    }
    
    // If manual, also download as file
    if (manual) {
      downloadBackup(backup, backupId);
    }
    
    return backupId;
  } catch (e) {
    console.error('[AutoBackup] Failed:', e);
    if (manual) {
      showErrorCard('백업', 'BACKUP_FAILED', escapeHtml(e.message));
    }
    return null;
  }
};

/**
 * Download backup as JSON file
 */
const downloadBackup = (backup, backupId) => {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `PPMS_BACKUP_${backupId}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  
  URL.revokeObjectURL(url);
};

/**
 * Get list of available backups
 */
export const getBackupList = () => {
  return JSON.parse(localStorage.getItem('ppms_backups') || '[]');
};

/**
 * Load backup by ID
 */
export const loadBackup = (backupId) => {
  const backup = localStorage.getItem('ppms_backup_' + backupId);
  if (!backup) {
    throw new Error('Backup not found: ' + backupId);
  }
  return JSON.parse(backup);
};

/**
 * Restore from backup
 */
export const restoreBackup = async (backupId) => {
  try {
    const backup = loadBackup(backupId);
    
    finishLog('복원', '백업 복원 시작...', 'info');
    
    // Restore each collection
    const { setDoc, doc } = await import('firebase/firestore');
    
    const restorePromises = [];
    
    // Restore users
    backup.collections.users.forEach(user => {
      restorePromises.push(setDoc(doc(db, 'users', user.id), user));
    });
    
    // Restore properties
    backup.collections.properties.forEach(prop => {
      restorePromises.push(setDoc(doc(db, 'properties', prop.id), prop));
    });
    
    // Restore announcements
    backup.collections.announcements.forEach(ann => {
      restorePromises.push(setDoc(doc(db, 'announcements', ann.id), ann));
    });
    
    await Promise.all(restorePromises);
    
    finishLog('복원', '백업 복원 완료', 'success');
    return true;
  } catch (e) {
    console.error('[AutoBackup] Restore failed:', e);
    showErrorCard('복원', 'RESTORE_FAILED', escapeHtml(e.message));
    return false;
  }
};

/**
 * Delete old backups
 */
export const cleanupOldBackups = (maxAge = 7) => {
  const backups = getBackupList();
  const now = new Date();
  const filtered = backups.filter(b => {
    const age = (now - new Date(b.createdAt)) / (1000 * 60 * 60 * 24);
    return age <= maxAge;
  });
  
  // Remove deleted backups from localStorage
  backups.forEach(b => {
    if (!filtered.find(f => f.id === b.id)) {
      localStorage.removeItem('ppms_backup_' + b.id);
    }
  });
  
  localStorage.setItem('ppms_backups', JSON.stringify(filtered));
  
  finishLog('백업', `${backups.length - filtered.length}개 오래된 백업 삭제됨`, 'success');
};

/**
 * Export backup to Excel (for admin download)
 */
export const exportBackupToExcel = async () => {
  try {
    finishLog('백업', '엑셀보내기 시작...', 'info');
    
    const uData = [];
    const pData = [];
    
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      uData.push(...usersSnap.docs.map(x => {
        const u = x.data();
        return {
          annotationUUID: u.uuid,
          PasswordHash: 'PROTECTED',
          JoinDate: u.joinDate ? u.joinDate.toDate().toISOString() : 'N/A',
          loginIP: u.lastIp || 'None',
          DualLogin: u.settings?.dual ? 'TRUE' : 'FALSE',
          Admin: u.role === 'admin' ? 'TRUE' : 'FALSE',
          Banned: u.banned ? 'TRUE' : 'FALSE',
          BanReason: u.banReason || '',
          ID: u.username
        };
      }));
    } catch (e) {
      console.warn('[AutoBackup] Users export failed:', e.message);
    }
    
    try {
      const propsSnap = await getDocs(collection(db, 'properties'));
      pData.push(...propsSnap.docs.map(x => {
        const p = x.data();
        return {
          DocumentID: x.id,
          MakeTime: p.createdAt ? p.createdAt.toDate().toISOString() : 'N/A',
          LastEditTime: p.updatedAt ? p.updatedAt.toDate().toISOString() : '',
          OwnerUUID: p.ownerUuid || 'Unknown',
          OwnerName: p.ownerName || 'Unknown',
          CoOwners: p.coOwners ? p.coOwners.join(',') : '',
          StartX: p.coords?.sx || 0,
          StartY: p.coords?.sy || 0,
          StartZ: p.coords?.sz || 0,
          EndX: p.coords?.ex || 0,
          EndY: p.coords?.ey || 0,
          EndZ: p.coords?.ez || 0,
          Type: p.type || '기타',
          Reason: p.desc || 'None',
          name: p.name || 'Unnamed',
          IsReported: p.isReported ? 'TRUE' : 'FALSE'
        };
      }));
    } catch (e) {
      console.warn('[AutoBackup] Properties export failed:', e.message);
    }
    
    const workbook = createWorkbook();
    addSheetFromJson(workbook, pData, 'PPMS_Properties');
    addSheetFromJson(workbook, uData, 'Users');
    await writeFile(workbook, `PPMS_BACKUP_${Date.now()}.xlsx`);
    
    finishLog('백업', '엑셀보내기 완료', 'success');
    return true;
  } catch (e) {
    console.error('[AutoBackup] Export failed:', e);
    showErrorCard('백업', 'EXPORT_FAILED', escapeHtml(e.message));
    return false;
  }
};

export default {
  initAutomatedBackup,
  stopAutomatedBackup,
  createBackup,
  getBackupList,
  loadBackup,
  restoreBackup,
  cleanupOldBackups,
  exportBackupToExcel
};
