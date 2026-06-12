export const customConfirm = (msg) => {
  return new Promise((resolve) => {
      const c = document.getElementById('custom-dialog-container');
      const o = document.createElement('div'); o.className = 'modal-overlay'; o.style.zIndex = '10001'; o.style.display = 'flex';
      o.innerHTML = `
        <div class="custom-dialog-box" style="background:white; padding:30px; border-radius:20px; width:400px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.3); animation:popUp 0.3s;">
          <i class="fa-solid fa-circle-exclamation" style="font-size:3rem; color:#ff5252; margin-bottom:15px;"></i>
          <h3 style="margin-bottom:20px; line-height:1.4; color:#333;">${msg}</h3>
          <div style="display:flex; gap:10px;">
              <button id="dlg-no" class="btn" style="background:#eee; color:#333; flex:1;">취소</button>
              <button id="dlg-yes" class="btn btn-danger" style="flex:1;">확인</button>
          </div>
        </div>`;
      c.appendChild(o);
      document.getElementById('dlg-yes').onclick = () => { resolve(true); o.remove(); };
      document.getElementById('dlg-no').onclick = () => { resolve(false); o.remove(); };
  });
};

export const customPrompt = (title, placeholder) => {
  return new Promise((resolve) => {
      const c = document.getElementById('custom-dialog-container');
      const o = document.createElement('div'); o.className = 'modal-overlay'; o.style.zIndex = '10001'; o.style.display = 'flex';
      o.innerHTML = `
        <div class="custom-dialog-box" style="background:white; padding:30px; border-radius:20px; width:400px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.3); animation:popUp 0.3s;">
          <h3 style="margin-bottom:15px; color:#333; font-weight:900;">${title}</h3>
          <input type="text" id="dlg-input" placeholder="${placeholder}" style="margin-bottom:20px; width:100%; padding:12px; border:2px solid #eee; border-radius:10px; outline:none;">
          <div style="display:flex; gap:10px;">
              <button id="dlg-no" class="btn" style="background:#eee; color:#333; flex:1;">취소</button>
              <button id="dlg-yes" class="btn btn-primary" style="flex:1;">확인</button>
          </div>
        </div>`;
      c.appendChild(o);
      document.getElementById('dlg-yes').onclick = () => { resolve(document.getElementById('dlg-input').value); o.remove(); };
      document.getElementById('dlg-no').onclick = () => { resolve(null); o.remove(); };
  });
};