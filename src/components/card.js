export const buildCardHtml = (p, id, currentUUID) => {
    // 권한 확인 (본인 또는 공동소유자)
    const myName = window.currentUsername;
    // 관리자 권한이 있으면 모든 권한 허용
    const isMainOwner = p.ownerUuid === currentUUID || window.isAdmin;
    // coOwners가 배열인지 확인 후 includes 체크
    const isCoOwner = Array.isArray(p.coOwners) && myName && p.coOwners.includes(myName);
    const hasPerm = isMainOwner || isCoOwner || !!window.isAdmin;

    // Handle GAS URLs - show icon initially, load image asynchronously
    const isGasUrl = p.imageUrl && p.imageUrl.startsWith('gas:');
    const hasValidImage = p.imageUrl && p.imageUrl !== 'none' && !isGasUrl;

    const style = hasValidImage ? `background-image:url('${p.imageUrl}')` : '';
    const icon = (hasValidImage || isGasUrl) ? '' : `<i class="fa-solid ${p.type==='집'?'fa-house':'fa-flag'}"></i>`;
    const gasDataAttr = isGasUrl ? `data-gas-url="${p.imageUrl}"` : '';
    const reportBadge = p.isReported ? `<div style="position:absolute;inset:0;background:rgba(255,255,255,0.8);color:var(--danger);display:flex;justify-content:center;align-items:center;font-weight:900;font-size:1.5rem;backdrop-filter:blur(2px);z-index:3;"> 신고 처리됨</div>` : '';

    let coOwnersHtml = '';
    // coOwners가 배열이고 유효한 항목만 필터링
    if (Array.isArray(p.coOwners) && p.coOwners.length > 0) {
        const validCoOwners = p.coOwners.filter(name => typeof name === 'string' && name.trim().length > 0);
        if (validCoOwners.length > 0) {
            coOwnersHtml = validCoOwners.map(name => 
                `<img src="https://minotar.net/helm/${encodeURIComponent(name)}/20.png" title="${encodeURIComponent(name)}" style="width:20px; height:20px; border-radius:4px; border:1px solid #e2e8f0; margin-left:-5px;" alt="${encodeURIComponent(name)}" onerror="this.style.display='none'; this.onerror=null;">`
            ).join('');
            coOwnersHtml = `<div style="display:flex; padding-left:10px; margin-left:10px; border-left:2px solid #edf2f7;">${coOwnersHtml}</div>`;
        }
    }

    return `
    <div class="card" onclick="window.location.hash='#prop/${id}';" style="cursor:pointer;">
        <div class="card-img" style="${style}" ${gasDataAttr}>
            ${icon}${reportBadge}
            <button class="card-menu-btn" onclick="window.event.stopPropagation(); window.toggleMenu('${id}')"><i class="fa-solid fa-ellipsis-vertical"></i></button>
            <div id="menu-${id}" class="card-menu-drop">
                ${hasPerm ? `
                <button class="menu-item" onclick="window.event.stopPropagation(); window.openEditModal('${id}')"><i class="fa-solid fa-pen"></i> 정보 수정</button>
                ` : ''}
                ${(isMainOwner) ? `
                <button class="menu-item" onclick="window.event.stopPropagation(); window.requestTransfer('${id}')"><i class="fa-solid fa-user-gear"></i> 대표 사유자 위임</button>
                <button class="menu-item" style="color:var(--danger);" onclick="window.event.stopPropagation(); window.deleteProp('${id}')"><i class="fa-solid fa-trash"></i> 삭제</button>
                ` : ''}
                <button class="menu-item" style="color:var(--danger);" onclick="window.event.stopPropagation(); window.reportAI('${id}', '${p.ownerUuid}')"><i class="fa-solid fa-robot"></i> 악성 신고(AI)</button>
            </div>
        </div>
        <div class="card-body">
            <div class="card-title">${p.name} <small style="font-weight:normal; color:#a0aec0; font-size:0.7rem;">(${p.type})</small></div>
            <div style="font-size:12px; color:var(--primary); margin-bottom:12px; font-weight:600; display:flex; align-items:center;">
                <img src="https://minotar.net/helm/${p.ownerUuid}/20.png" style="border-radius:4px; margin-right:6px;" onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22%3E%3Crect fill=%22%23ccc%22 width=%2220%22 height=%2220%22/%3E%3C/svg%3E'; this.onerror=null;">
                ${p.ownerName}
                ${coOwnersHtml}
                ${p.world === 'nether' ? '<span title="네더" style="margin-left:6px; font-size:14px;">🔥</span>' : '<span title="오버월드" style="margin-left:6px; font-size:14px;">🌍</span>'}
            </div>
            <div style="font-size:11px; color:#718096; margin-bottom:8px; font-family:monospace;">X: ${p.coords?.sx ?? '?'} ~ ${p.coords?.ex ?? '?'} &nbsp; / &nbsp; Y: ${p.coords?.sy ?? '?'} ~ ${p.coords?.ey ?? '?'} &nbsp; / &nbsp; Z: ${p.coords?.sz ?? '?'} ~ ${p.coords?.ez ?? '?'}</div>
            <div class="card-desc">${p.desc || "설명이 없습니다."}</div>
            <div style="margin-top:15px; font-size:10px; color:#cbd5e0; border-top:1px solid var(--border); padding-top:10px; font-weight:bold; display:flex; flex-direction:column; gap:6px;">
                <div style="font-size:11px; color:#94a3b8; font-weight:600;">마지막 수정: ${(() => {
                    const d = p.updatedAt ? p.updatedAt.toDate() : (p.createdAt ? p.createdAt.toDate() : null);
                    return d ? d.toLocaleString() : '정보 없음';
                })()}</div>
            </div>
        </div>
    </div>`;
};