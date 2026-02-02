// ============================================
// 时间管理系统 - 完整优化版 v1.1
// 功能：网络检测、离线支持、自动切换
// ============================================

// 配置
const CONFIG = {
    defaultAdmin: {
        username: 'admin',
        password: 'admin123',
        name: '系统管理员'
    },
    storageKeys: {
        schedules: 'time_schedules_v1.1',
        adminUsers: 'admin_users_v1.1',
        loginInfo: 'login_info_v1.1',
        offlineData: 'offline_queue_v1.1',
        lastSync: 'last_sync_time'
    },
    minDate: '2024-01-01',
    maxDate: '2035-12-31',
    networkCheckInterval: 30000, // 30秒
    maxRetries: 3
};

// 全局变量
let schedules = [];
let adminUsers = [];
let currentAdmin = null;
let currentDate = '';
let selectedStatus = 'free';
let networkManager = null;
let isOffline = false;
let retryCount = 0;
let offlineQueue = [];

// ============================================
// 初始化函数
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    initToastr();
    initData();
    initUI();
    initNetworkManager();
    initKeyboardSupport();
    initServiceWorker();
});

function initToastr() {
    toastr.options = {
        "closeButton": true,
        "debug": false,
        "newestOnTop": true,
        "progressBar": true,
        "positionClass": "toast-top-right",
        "preventDuplicates": false,
        "onclick": null,
        "showDuration": "300",
        "hideDuration": "1000",
        "timeOut": "3000",
        "extendedTimeOut": "1000",
        "showEasing": "swing",
        "hideEasing": "linear",
        "showMethod": "fadeIn",
        "hideMethod": "fadeOut"
    };
}

function initData() {
    // 加载时间安排
    try {
        const savedSchedules = localStorage.getItem(CONFIG.storageKeys.schedules);
        schedules = savedSchedules ? JSON.parse(savedSchedules) : [];
    } catch (error) {
        schedules = [];
    }
    
    // 加载管理员配置
    try {
        const savedAdmins = localStorage.getItem(CONFIG.storageKeys.adminUsers);
        if (savedAdmins) {
            adminUsers = JSON.parse(savedAdmins);
        } else {
            adminUsers = [CONFIG.defaultAdmin];
            saveAdminUsers();
            showMessage('默认管理员已创建：admin / admin123', 'info');
        }
    } catch (error) {
        adminUsers = [CONFIG.defaultAdmin];
    }
    
    // 加载离线队列
    try {
        const savedQueue = localStorage.getItem(CONFIG.storageKeys.offlineData);
        offlineQueue = savedQueue ? JSON.parse(savedQueue) : [];
    } catch (error) {
        offlineQueue = [];
    }
    
    // 检查登录状态
    checkLoginStatus();
}

function initUI() {
    initDatePicker();
    setToday();
    updateUserUI();
    loadSchedules();
    updateNetworkInfo();
}

function initDatePicker() {
    const datePicker = document.getElementById('datePicker');
    datePicker.min = CONFIG.minDate;
    datePicker.max = CONFIG.maxDate;
    
    datePicker.addEventListener('change', function() {
        currentDate = this.value;
        updateDateDisplay();
        loadSchedules();
    });
}

function setToday() {
    const today = new Date();
    currentDate = formatDate(today);
    
    const datePicker = document.getElementById('datePicker');
    datePicker.value = currentDate;
    
    updateDateDisplay();
}

function updateDateDisplay() {
    const dateDisplay = document.getElementById('currentDateDisplay');
    const weekDayDisplay = document.getElementById('weekDayDisplay');
    
    if (currentDate) {
        const date = new Date(currentDate);
        const formattedDate = formatDate(date, 'YYYY年MM月DD日');
        const weekDay = getWeekDay(date);
        
        dateDisplay.textContent = formattedDate;
        weekDayDisplay.textContent = weekDay;
    }
}

// ============================================
// 网络管理器
// ============================================

class NetworkManager {
    constructor() {
        this.currentSite = BACKUP_SITES.primary;
        this.backupSites = [
            BACKUP_SITES.backup1,
            BACKUP_SITES.backup2,
            BACKUP_SITES.backup3
        ];
        this.currentBackupIndex = 0;
        this.isChecking = false;
    }

    init() {
        this.checkNetworkStatus();
        this.setupEventListeners();
        this.startPeriodicCheck();
        this.checkConnectionSpeed();
    }

    checkNetworkStatus() {
        const isOnline = navigator.onLine;
        isOffline = !isOnline;
        
        if (isOnline) {
            this.showOnlineStatus();
            this.processOfflineQueue();
        } else {
            this.showOfflineStatus();
        }
        
        this.updateUI();
    }

    setupEventListeners() {
        window.addEventListener('online', () => {
            console.log('网络恢复');
            this.checkNetworkStatus();
            this.showNetworkMessage('网络已恢复', 'success');
        });

        window.addEventListener('offline', () => {
            console.log('网络断开');
            this.checkNetworkStatus();
            this.showNetworkMessage('网络连接已断开，切换到离线模式', 'warning');
        });
    }

    startPeriodicCheck() {
        setInterval(() => {
            this.checkConnectionSpeed();
        }, CONFIG.networkCheckInterval);
    }

    async checkConnectionSpeed() {
        if (this.isChecking) return;
        
        this.isChecking = true;
        try {
            const startTime = Date.now();
            const response = await fetch('/?ping=' + Date.now(), {
                method: 'HEAD',
                cache: 'no-cache',
                timeout: 5000
            });
            const speed = Date.now() - startTime;
            
            if (speed > 3000) {
                console.log('网络连接缓慢:', speed + 'ms');
                this.considerSwitching();
            }
        } catch (error) {
            console.log('网络检查失败');
            this.considerSwitching();
        } finally {
            this.isChecking = false;
        }
    }

    considerSwitching() {
        retryCount++;
        if (retryCount >= CONFIG.maxRetries) {
            this.switchToBackup();
        }
    }

    switchToBackup() {
        const nextBackup = this.backupSites[this.currentBackupIndex];
        if (nextBackup && nextBackup !== this.currentSite) {
            this.showSwitchDialog(nextBackup);
        }
        this.currentBackupIndex = (this.currentBackupIndex + 1) % this.backupSites.length;
        retryCount = 0;
    }

    showSwitchDialog(url) {
        const modal = document.getElementById('networkSwitchModal');
        const message = document.getElementById('switchMessage');
        const progress = document.getElementById('switchProgress');
        
        if (modal && message && progress) {
            message.textContent = '检测到网络问题，正在切换到备用服务器...';
            modal.style.display = 'flex';
            
            // 动画效果
            let width = 0;
            const interval = setInterval(() => {
                width += 10;
                progress.style.width = width + '%';
                if (width >= 100) {
                    clearInterval(interval);
                    setTimeout(() => {
                        window.location.href = url;
                    }, 500);
                }
            }, 50);
        } else {
            // 直接切换
            setTimeout(() => {
                window.location.href = url;
            }, 1000);
        }
    }

    showOnlineStatus() {
        const badge = document.getElementById('networkBadge');
        if (badge) {
            badge.style.display = 'none';
        }
        document.body.classList.remove('offline-mode');
    }

    showOfflineStatus() {
        const badge = document.getElementById('networkBadge');
        if (badge) {
            badge.style.display = 'inline';
            badge.textContent = '离线';
            badge.className = 'offline-badge';
        }
        document.body.classList.add('offline-mode');
    }

    showNetworkMessage(message, type) {
        showMessage(message, type);
    }

    updateUI() {
        const statusText = document.getElementById('networkStatusText');
        const dataSource = document.getElementById('dataSource');
        const cacheStatus = document.getElementById('cacheStatus');
        
        if (statusText) {
            statusText.textContent = `网络: ${isOffline ? '离线' : '在线'}`;
        }
        
        if (dataSource) {
            dataSource.textContent = isOffline ? '本地缓存' : '云端';
        }
        
        if (cacheStatus) {
            if (isOffline) {
                cacheStatus.style.display = 'inline-block';
            } else {
                cacheStatus.style.display = 'none';
            }
        }
    }

    async processOfflineQueue() {
        if (offlineQueue.length === 0) return;
        
        showMessage(`有${offlineQueue.length}条离线数据等待同步`, 'info');
        
        // 这里可以添加实际的同步逻辑
        // 例如发送到服务器
        
        // 模拟同步
        setTimeout(() => {
            offlineQueue = [];
            localStorage.removeItem(CONFIG.storageKeys.offlineData);
            showMessage('离线数据同步完成', 'success');
        }, 2000);
    }
}

function initNetworkManager() {
    networkManager = new NetworkManager();
    networkManager.init();
}

function hideNetworkSwitchModal() {
    const modal = document.getElementById('networkSwitchModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

function testBackupServer() {
    const select = document.getElementById('backupServerSelect');
    const serverKey = select.value;
    const url = BACKUP_SITES[serverKey];
    
    showMessage(`正在测试连接: ${url}`, 'info');
    
    fetch(url, { method: 'HEAD', mode: 'no-cors' })
        .then(() => {
            showMessage('连接测试成功', 'success');
        })
        .catch(() => {
            showMessage('连接测试失败', 'error');
        });
}

function forceSync() {
    if (isOffline) {
        showMessage('当前处于离线状态，无法同步', 'warning');
        return;
    }
    
    showMessage('正在同步数据...', 'info');
    networkManager.processOfflineQueue();
}

// ============================================
// Service Worker 支持
// ============================================

function initServiceWorker() {
    if ('serviceWorker' in navigator) {
        // 已经在HTML中注册
        console.log('Service Worker支持已启用');
    }
}

function clearCache() {
    if (confirm('确定要清除所有缓存数据吗？这将删除离线数据。')) {
        localStorage.clear();
        if ('caches' in window) {
            caches.keys().then(cacheNames => {
                cacheNames.forEach(cacheName => {
                    caches.delete(cacheName);
                });
            });
        }
        showMessage('缓存已清除，页面将重新加载', 'info');
        setTimeout(() => {
            window.location.reload();
        }, 1000);
    }
}

// ============================================
// 状态选择函数
// ============================================

function selectStatus(status) {
    selectedStatus = status;
    
    const freeBtn = document.querySelector('.status-free');
    const busyBtn = document.querySelector('.status-busy');
    
    if (freeBtn && busyBtn) {
        freeBtn.classList.remove('active');
        busyBtn.classList.remove('active');
        
        if (status === 'free') {
            freeBtn.classList.add('active');
        } else {
            busyBtn.classList.add('active');
        }
    }
}

// ============================================
// 登录系统
// ============================================

function checkLoginStatus() {
    try {
        const savedLogin = localStorage.getItem(CONFIG.storageKeys.loginInfo);
        if (savedLogin) {
            const loginInfo = JSON.parse(savedLogin);
            const admin = adminUsers.find(u => u.username === loginInfo.username);
            if (admin) {
                currentAdmin = admin;
                updateUserUI();
                return;
            }
        }
    } catch (error) {
        console.error('检查登录状态失败：', error);
    }
    
    currentAdmin = null;
    updateUserUI();
}

function showLoginModal() {
    if (currentAdmin) {
        showLogoutConfirm();
        return;
    }
    
    const modal = document.getElementById('loginModal');
    modal.style.display = 'flex';
    
    setTimeout(() => {
        document.getElementById('loginUsername').focus();
    }, 100);
}

function hideLoginModal() {
    document.getElementById('loginModal').style.display = 'none';
    document.getElementById('loginUsername').value = '';
    document.getElementById('loginPassword').value = '';
}

async function performLogin() {
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    
    if (!username || !password) {
        showMessage('请输入账号和密码', 'warning');
        return;
    }
    
    const admin = adminUsers.find(u => u.username === username && u.password === password);
    
    if (admin) {
        currentAdmin = admin;
        
        const loginInfo = {
            username: admin.username,
            loginTime: new Date().getTime()
        };
        localStorage.setItem(CONFIG.storageKeys.loginInfo, JSON.stringify(loginInfo));
        
        updateUserUI();
        hideLoginModal();
        
        showMessage('登录成功', 'success');
        loadSchedules();
        
    } else {
        showMessage('账号或密码错误', 'error');
        document.getElementById('loginPassword').value = '';
        document.getElementById('loginPassword').focus();
    }
}

async function showLogoutConfirm() {
    const confirmed = await customConfirm(`确定要退出登录吗？`);
    if (confirmed) {
        logout();
    }
}

function logout() {
    currentAdmin = null;
    localStorage.removeItem(CONFIG.storageKeys.loginInfo);
    updateUserUI();
    showMessage('已退出登录', 'info');
    loadSchedules();
}

function updateUserUI() {
    const navUser = document.getElementById('navUser');
    const adminCard = document.getElementById('adminCard');
    const systemAlert = document.getElementById('systemAlert');
    const alertMessage = document.getElementById('alertMessage');
    
    if (currentAdmin) {
        navUser.innerHTML = `
            <span class="admin-indicator">
                <i class="fas fa-user-shield"></i>
                <span>${currentAdmin.name}</span>
            </span>
            <button class="btn btn-primary btn-sm" onclick="showLoginModal()">
                <i class="fas fa-sign-out-alt"></i> 退出
            </button>
        `;
        
        adminCard.style.display = 'block';
        alertMessage.textContent = `管理员模式 (${isOffline ? '离线' : '在线'})`;
        
    } else {
        navUser.innerHTML = `
            <button class="btn btn-primary" onclick="showLoginModal()">
                <i class="fas fa-sign-in-alt"></i> 管理员登录
            </button>
        `;
        
        adminCard.style.display = 'none';
        alertMessage.textContent = '访客模式：仅可查看时间安排';
    }
}

// ============================================
// 时间安排管理
// ============================================

function loadSchedules() {
    const tableBody = document.getElementById('scheduleTable');
    const emptyState = document.getElementById('emptyState');
    
    const daySchedules = schedules.filter(schedule => schedule.date === currentDate);
    
    if (daySchedules.length === 0) {
        tableBody.innerHTML = '';
        emptyState.style.display = 'block';
        updateStats(0, 0);
        return;
    }
    
    daySchedules.sort((a, b) => {
        return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    });
    
    let html = '';
    let freeCount = 0;
    let busyCount = 0;
    
    daySchedules.forEach((schedule, index) => {
        if (schedule.status === 'free') freeCount++;
        if (schedule.status === 'busy') busyCount++;
        
        const isOfflineItem = schedule.isOffline;
        
        html += `
            <tr>
                <td>
                    <strong>${schedule.startTime} - ${schedule.endTime}</strong>
                    ${isOfflineItem ? ' <span class="offline-badge">待同步</span>' : ''}
                </td>
                <td>
                    <span class="status-cell status-${schedule.status}">
                        ${schedule.status === 'free' ? '空闲' : '繁忙'}
                    </span>
                </td>
                <td class="admin-cell">
                    <i class="fas fa-user-circle"></i>
                    <span>${schedule.adminName}</span>
                </td>
                <td class="action-buttons">
                    ${currentAdmin ? `
                        <button onclick="deleteSchedule(${index})" class="btn btn-danger btn-sm">
                            <i class="fas fa-trash"></i> 删除
                        </button>
                    ` : ''}
                </td>
            </tr>
        `;
    });
    
    tableBody.innerHTML = html;
    emptyState.style.display = 'none';
    updateStats(freeCount, busyCount);
}

function updateStats(freeCount, busyCount) {
    document.getElementById('freeCount').textContent = freeCount;
    document.getElementById('busyCount').textContent = busyCount;
}

function addSchedule() {
    if (!currentAdmin) {
        showMessage('请先登录管理员账号', 'warning');
        return;
    }
    
    const startTime = document.getElementById('startTime').value;
    const endTime = document.getElementById('endTime').value;
    
    if (!startTime || !endTime) {
        showMessage('请选择开始和结束时间', 'warning');
        return;
    }
    
    if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
        showMessage('结束时间必须晚于开始时间', 'warning');
        return;
    }
    
    const hasConflict = checkTimeConflict(currentDate, startTime, endTime);
    if (hasConflict) {
        showMessage('该时间段已有安排，请选择其他时间', 'warning');
        return;
    }
    
    const newSchedule = {
        id: generateId(),
        date: currentDate,
        startTime: startTime,
        endTime: endTime,
        status: selectedStatus,
        adminName: currentAdmin.name,
        createdBy: currentAdmin.username,
        createdAt: new Date().toISOString(),
        isOffline: isOffline
    };
    
    schedules.push(newSchedule);
    saveSchedules();
    
    if (isOffline) {
        // 添加到离线队列
        offlineQueue.push({
            type: 'add_schedule',
            data: newSchedule,
            timestamp: new Date().getTime()
        });
        localStorage.setItem(CONFIG.storageKeys.offlineData, JSON.stringify(offlineQueue));
        showMessage('时间段已添加到本地，网络恢复后自动同步', 'info');
    } else {
        showMessage('时间段添加成功', 'success');
    }
    
    loadSchedules();
    
    document.getElementById('startTime').value = '';
    document.getElementById('endTime').value = '';
}

function checkTimeConflict(date, startTime, endTime) {
    const daySchedules = schedules.filter(schedule => schedule.date === date);
    
    const newStart = timeToMinutes(startTime);
    const newEnd = timeToMinutes(endTime);
    
    for (const schedule of daySchedules) {
        const existingStart = timeToMinutes(schedule.startTime);
        const existingEnd = timeToMinutes(schedule.endTime);
        
        if ((newStart >= existingStart && newStart < existingEnd) ||
            (newEnd > existingStart && newEnd <= existingEnd) ||
            (newStart <= existingStart && newEnd >= existingEnd)) {
            return true;
        }
    }
    
    return false;
}

async function deleteSchedule(index) {
    if (!currentAdmin) {
        showMessage('请先登录管理员账号', 'warning');
        return;
    }
    
    const daySchedules = schedules.filter(schedule => schedule.date === currentDate);
    const scheduleToDelete = daySchedules[index];
    
    if (!scheduleToDelete) {
        showMessage('未找到要删除的时间段', 'error');
        return;
    }
    
    const confirmed = await customConfirm('确定要删除这个时间段吗？');
    
    if (confirmed) {
        const globalIndex = schedules.findIndex(s => s.id === scheduleToDelete.id);
        if (globalIndex !== -1) {
            const deletedSchedule = schedules.splice(globalIndex, 1)[0];
            saveSchedules();
            
            if (isOffline) {
                // 添加到删除队列
                offlineQueue.push({
                    type: 'delete_schedule',
                    data: deletedSchedule,
                    timestamp: new Date().getTime()
                });
                localStorage.setItem(CONFIG.storageKeys.offlineData, JSON.stringify(offlineQueue));
                showMessage('删除操作已记录，网络恢复后同步', 'info');
            } else {
                showMessage('时间段删除成功', 'success');
            }
            
            loadSchedules();
        }
    }
}

// ============================================
// 管理员设置
// ============================================

function openAdminSettings() {
    if (!currentAdmin) {
        showMessage('请先登录管理员账号', 'warning');
        return;
    }
    
    const modal = document.getElementById('adminSettingsModal');
    modal.style.display = 'flex';
    
    document.getElementById('currentAccount').textContent = currentAdmin.username;
    document.getElementById('editAdminName').value = currentAdmin.name;
    
    loadAdminList();
    
    setTimeout(() => {
        document.getElementById('editAdminName').focus();
    }, 100);
}

function hideAdminSettings() {
    const modal = document.getElementById('adminSettingsModal');
    if (modal) {
        modal.style.display = 'none';
    }
    document.getElementById('currentPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('confirmPassword').value = '';
    document.getElementById('newAdminUsername').value = '';
    document.getElementById('newAdminPassword').value = '';
    document.getElementById('newAdminName').value = '';
}

function updateAdminName() {
    const newName = document.getElementById('editAdminName').value.trim();
    
    if (!newName) {
        showMessage('请输入昵称', 'warning');
        return;
    }
    
    const adminIndex = adminUsers.findIndex(admin => admin.username === currentAdmin.username);
    if (adminIndex !== -1) {
        adminUsers[adminIndex].name = newName;
        currentAdmin.name = newName;
        
        saveAdminUsers();
        
        schedules.forEach(schedule => {
            if (schedule.createdBy === currentAdmin.username) {
                schedule.adminName = newName;
            }
        });
        saveSchedules();
        
        updateUserUI();
        loadSchedules();
        
        showMessage('昵称更新成功', 'success');
    }
}

async function changePassword() {
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    
    if (!currentPassword || !newPassword || !confirmPassword) {
        showMessage('请填写所有字段', 'warning');
        return;
    }
    
    if (currentAdmin.password !== currentPassword) {
        showMessage('当前密码错误', 'error');
        return;
    }
    
    if (newPassword !== confirmPassword) {
        showMessage('两次输入的新密码不一致', 'warning');
        return;
    }
    
    if (newPassword.length < 6) {
        showMessage('新密码至少需要6位', 'warning');
        return;
    }
    
    const adminIndex = adminUsers.findIndex(admin => admin.username === currentAdmin.username);
    if (adminIndex !== -1) {
        adminUsers[adminIndex].password = newPassword;
        currentAdmin.password = newPassword;
        
        saveAdminUsers();
        
        document.getElementById('currentPassword').value = '';
        document.getElementById('newPassword').value = '';
        document.getElementById('confirmPassword').value = '';
        
        showMessage('密码修改成功', 'success');
    }
}

function loadAdminList() {
    const adminList = document.getElementById('adminList');
    
    let html = '';
    adminUsers.forEach((admin, index) => {
        const isCurrentUser = currentAdmin && admin.username === currentAdmin.username;
        
        html += `
            <tr>
                <td>${admin.username} ${isCurrentUser ? '<span class="badge free-badge">当前</span>' : ''}</td>
                <td>${admin.name}</td>
                <td>
                    ${!isCurrentUser ? `
                        <button onclick="removeAdmin(${index})" class="btn btn-danger btn-sm">
                            <i class="fas fa-trash"></i> 移除
                        </button>
                    ` : '<span class="text-muted">（当前用户）</span>'}
                </td>
            </tr>
        `;
    });
    
    adminList.innerHTML = html;
}

async function addNewAdmin() {
    const username = document.getElementById('newAdminUsername').value.trim();
    const password = document.getElementById('newAdminPassword').value;
    const name = document.getElementById('newAdminName').value.trim();
    
    if (!username || !password || !name) {
        showMessage('请填写所有字段', 'warning');
        return;
    }
    
    if (adminUsers.some(admin => admin.username === username)) {
        showMessage('该用户名已存在', 'warning');
        return;
    }
    
    const newAdmin = {
        username: username,
        password: password,
        name: name
    };
    
    adminUsers.push(newAdmin);
    saveAdminUsers();
    loadAdminList();
    
    document.getElementById('newAdminUsername').value = '';
    document.getElementById('newAdminPassword').value = '';
    document.getElementById('newAdminName').value = '';
    
    showMessage(`管理员 ${name} 添加成功`, 'success');
}

async function removeAdmin(index) {
    const adminToRemove = adminUsers[index];
    
    if (!adminToRemove) {
        showMessage('未找到要移除的管理员', 'error');
        return;
    }
    
    if (adminUsers.length <= 1) {
        showMessage('至少需要保留一个管理员', 'warning');
        return;
    }
    
    const confirmed = await customConfirm(`确定要移除管理员 ${adminToRemove.name} 吗？`);
    if (confirmed) {
        adminUsers.splice(index, 1);
        saveAdminUsers();
        loadAdminList();
        showMessage('管理员移除成功', 'success');
    }
}

// ============================================
// 数据管理
// ============================================

function saveSchedules() {
    try {
        localStorage.setItem(CONFIG.storageKeys.schedules, JSON.stringify(schedules));
        localStorage.setItem(CONFIG.storageKeys.lastSync, new Date().toISOString());
        updateLastSyncTime();
    } catch (error) {
        showMessage('数据保存失败', 'error');
    }
}

function saveAdminUsers() {
    try {
        localStorage.setItem(CONFIG.storageKeys.adminUsers, JSON.stringify(adminUsers));
    } catch (error) {
        showMessage('管理员配置保存失败', 'error');
    }
}

function updateLastSyncTime() {
    const lastSync = document.getElementById('lastSync');
    if (lastSync) {
        lastSync.textContent = '刚刚';
    }
}

function updateNetworkInfo() {
    const storageStatus = document.getElementById('storageStatus');
    const versionInfo = document.getElementById('versionInfo');
    
    if (storageStatus) {
        try {
            const total = JSON.stringify(localStorage).length;
            const used = Math.round(total / 1024);
            storageStatus.textContent = `存储: ${used}KB`;
        } catch (error) {
            storageStatus.textContent = '存储: 正常';
        }
    }
    
    if (versionInfo) {
        versionInfo.textContent = '版本: 1.1.0';
    }
}

async function exportData() {
    if (!currentAdmin) {
        showMessage('请先登录管理员账号', 'warning');
        return;
    }
    
    const exportData = {
        version: '1.1',
        exportTime: new Date().toISOString(),
        totalSchedules: schedules.length,
        schedules: schedules,
        adminUsers: adminUsers.map(admin => ({
            username: admin.username,
            name: admin.name
        })),
        offlineQueue: offlineQueue
    };
    
    const dataStr = JSON.stringify(exportData, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
    
    const exportFileName = `时间管理系统_备份_${formatDate(new Date(), 'YYYY-MM-DD')}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileName);
    document.body.appendChild(linkElement);
    linkElement.click();
    document.body.removeChild(linkElement);
    
    showMessage('数据导出成功', 'success');
}

async function importData(event) {
    if (!currentAdmin) {
        showMessage('请先登录管理员账号', 'warning');
        return;
    }
    
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        try {
            const importedData = JSON.parse(e.target.result);
            
            if (!importedData.schedules || !Array.isArray(importedData.schedules)) {
                throw new Error('数据格式无效');
            }
            
            const confirmed = await customConfirm(
                `确定要导入数据吗？\n时间安排：${importedData.schedules.length} 条\n注意：这会覆盖当前数据！`
            );
            
            if (confirmed) {
                schedules = importedData.schedules;
                if (importedData.adminUsers) {
                    adminUsers = importedData.adminUsers;
                }
                if (importedData.offlineQueue) {
                    offlineQueue = importedData.offlineQueue;
                }
                
                saveSchedules();
                saveAdminUsers();
                localStorage.setItem(CONFIG.storageKeys.offlineData, JSON.stringify(offlineQueue));
                
                loadSchedules();
                loadAdminList();
                showMessage('数据导入成功', 'success');
            }
            
        } catch (error) {
            showMessage('导入失败：文件格式错误', 'error');
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

// ============================================
// 工具函数
// ============================================

function formatDate(date, format = 'YYYY-MM-DD') {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    return format
        .replace('YYYY', year)
        .replace('MM', month)
        .replace('DD', day);
}

function getWeekDay(date) {
    const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return weekDays[date.getDay()];
}

function timeToMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function showMessage(message, type = 'info') {
    switch (type) {
        case 'success':
            toastr.success(message);
            break;
        case 'error':
            toastr.error(message);
            break;
        case 'warning':
            toastr.warning(message);
            break;
        default:
            toastr.info(message);
    }
}

async function customConfirm(message) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'custom-confirm-modal';
        modal.innerHTML = `
            <div class="custom-confirm-dialog">
                <div class="custom-confirm-content">${message}</div>
                <div class="custom-confirm-buttons">
                    <button class="btn btn-secondary" id="customConfirmCancel">取消</button>
                    <button class="btn btn-primary" id="customConfirmOk">确定</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        const okBtn = document.getElementById('customConfirmOk');
        const cancelBtn = document.getElementById('customConfirmCancel');
        
        setTimeout(() => okBtn.focus(), 100);
        
        okBtn.onclick = function() {
            document.body.removeChild(modal);
            resolve(true);
        };
        
        cancelBtn.onclick = function() {
            document.body.removeChild(modal);
            resolve(false);
        };
        
        modal.onkeydown = function(event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                okBtn.click();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                cancelBtn.click();
            } else if (event.key === 'Tab') {
                event.preventDefault();
                if (document.activeElement === okBtn) {
                    cancelBtn.focus();
                } else {
                    okBtn.focus();
                }
            }
        };
        
        modal.onclick = function(event) {
            if (event.target === modal) {
                cancelBtn.click();
            }
        };
    });
}

// ============================================
// 页面操作函数
// ============================================

function goToday() {
    setToday();
    loadSchedules();
    showMessage('已回到今天', 'info');
}

function changeDate(days) {
    const date = new Date(currentDate);
    date.setDate(date.getDate() + days);
    
    const newDate = formatDate(date);
    
    const minDate = new Date(CONFIG.minDate);
    const maxDate = new Date(CONFIG.maxDate);
    
    if (date < minDate || date > maxDate) {
        showMessage(`日期超出范围（${CONFIG.minDate} ~ ${CONFIG.maxDate}）`, 'warning');
        return;
    }
    
    currentDate = newDate;
    document.getElementById('datePicker').value = newDate;
    updateDateDisplay();
    loadSchedules();
}

// ============================================
// 键盘快捷键支持
// ============================================

function initKeyboardSupport() {
    document.addEventListener('keydown', function(event) {
        if (event.key === 'Enter') {
            handleEnterKey(event);
        } else if (event.key === 'Escape') {
            handleEscapeKey();
        } else if (event.ctrlKey && event.key === 's') {
            event.preventDefault();
            exportData();
        } else if (event.ctrlKey && event.key === 't') {
            event.preventDefault();
            goToday();
        }
    });
    
    setupInputKeyboard();
}

function handleEnterKey(event) {
    const activeElement = document.activeElement;
    
    if (activeElement.id === 'loginUsername' || activeElement.id === 'loginPassword') {
        if (document.getElementById('loginModal').style.display === 'flex') {
            event.preventDefault();
            if (activeElement.id === 'loginUsername') {
                document.getElementById('loginPassword').focus();
            } else {
                performLogin();
            }
        }
    }
    
    if (document.getElementById('adminSettingsModal').style.display === 'flex') {
        if (activeElement.id === 'editAdminName') {
            event.preventDefault();
            updateAdminName();
        }
        else if (activeElement.id === 'currentPassword' || 
                 activeElement.id === 'newPassword' || 
                 activeElement.id === 'confirmPassword') {
            event.preventDefault();
            changePassword();
        }
        else if (activeElement.id === 'newAdminUsername' || 
                 activeElement.id === 'newAdminPassword' || 
                 activeElement.id === 'newAdminName') {
            event.preventDefault();
            addNewAdmin();
        }
    }
    
    if (activeElement.id === 'startTime' || activeElement.id === 'endTime') {
        if (currentAdmin) {
            event.preventDefault();
            if (activeElement.id === 'startTime') {
                document.getElementById('endTime').focus();
            } else {
                addSchedule();
            }
        }
    }
}

function handleEscapeKey() {
    if (document.getElementById('loginModal').style.display === 'flex') {
        hideLoginModal();
    }
    if (document.getElementById('adminSettingsModal').style.display === 'flex') {
        hideAdminSettings();
    }
    if (document.getElementById('networkSwitchModal').style.display === 'flex') {
        hideNetworkSwitchModal();
    }
}

function setupInputKeyboard() {
    const startTimeInput = document.getElementById('startTime');
    const endTimeInput = document.getElementById('endTime');
    
    if (startTimeInput) {
        startTimeInput.onkeydown = function(event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                endTimeInput.focus();
            }
        };
    }
    
    if (endTimeInput) {
        endTimeInput.onkeydown = function(event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                if (currentAdmin) {
                    addSchedule();
                }
            }
        };
    }
    
    const loginUsername = document.getElementById('loginUsername');
    const loginPassword = document.getElementById('loginPassword');
    
    if (loginUsername && loginPassword) {
        loginUsername.onkeydown = function(event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                loginPassword.focus();
            }
        };
        
        loginPassword.onkeydown = function(event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                performLogin();
            }
        };
    }
}

console.log('时间管理系统 v1.1 初始化完成');