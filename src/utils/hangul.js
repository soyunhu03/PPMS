// Korean search utilities using es-hangul library
import { getChoseong, canBeChoseong } from 'es-hangul';

export const toChoseong = (str) => {
  if(!str) return '';
  // Use es-hangul for accurate choseong conversion
  return str.split('').map(char => {
    const code = char.charCodeAt(0);
    if(code >= 0xAC00 && code <= 0xD7A3) {
      // Korean character - extract choseong using es-hangul
      return getChoseong(char) || char;
    }
    return char;
  }).join('');
};

export const matchHangul = (target, query) => {
  if(!query) return true;
  const q = String(query).trim();
  const t = String(target || '').trim();
  if(!t) return false;
  
  const lowerT = t.toLowerCase();
  const lowerQ = q.toLowerCase();
  
  // Plain substring match first
  if(lowerT.includes(lowerQ)) return true;
  
  // Check if query is all choseong (initial consonants)
  const isChoseongOnly = q.split('').every(char => canBeChoseong(char));
  
  if(isChoseongOnly) {
    // Convert target to choseong and check for match
    const targetChoseong = toChoseong(t);
    return targetChoseong.includes(q);
  }
  
  return false;
};

export default { toChoseong, matchHangul };
