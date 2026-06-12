export const fetchUUID = async (name) => {
  if (!name || typeof name !== 'string') {
    console.error('fetchUUID: invalid name provided', name);
    return null;
  }
  
  const trimmedName = name.trim();
  if (!trimmedName) {
    console.error('fetchUUID: empty name after trim');
    return null;
  }
  
  try {
    const res = await fetch(`https://api.ashcon.app/mojang/v2/user/${encodeURIComponent(trimmedName)}`);
    if (res.ok) { 
      const data = await res.json(); 
      // 무조건 하이픈 제거
      return { uuid: data.uuid.replace(/-/g, ''), name: data.username }; 
    }
    console.warn('ashcon.app lookup failed:', res.status);
  } catch(e) {
    console.warn('ashcon.app error:', e.message);
  }
  
  try {
    const res = await fetch(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(trimmedName)}`);
    if (!res.ok) {
      console.warn('playerdb.co lookup failed:', res.status);
      return null;
    }
    const data = await res.json(); 
    if (!data.success) {
      console.warn('playerdb.co: player not found');
      return null;
    }
    // 여기서도 하이픈 완벽 제거
    return { uuid: data.data.player.id.replace(/-/g, ''), name: data.data.player.username };
  } catch(e) { 
    console.error('playerdb.co error:', e.message);
    return null; 
  }
};