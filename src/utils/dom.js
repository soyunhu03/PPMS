export const openModal = (id) => { 
  const el = document.getElementById(id); 
  if(el) { el.classList.remove('hidden'); el.style.display = 'flex'; } 
};

export const closeModal = (id) => { 
  const el = document.getElementById(id); 
  if(el) { el.classList.add('hidden'); el.style.display = 'none'; } 
};

export const setupModalClosers = () => { 
  document.querySelectorAll('.close-modal').forEach(btn => { 
    btn.onclick = (e) => { 
      const o = e.target.closest('.modal-overlay'); 
      if(o) { o.classList.add('hidden'); o.style.display = 'none'; }
    }; 
  }); 
};