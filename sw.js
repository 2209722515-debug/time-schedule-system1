// ============================================
// 时间管理系统 - Service Worker
// 版本: 1.1.0
// 功能: 离线缓存、资源预加载、更新管理
// ============================================

const CACHE_NAME = 'time-schedule-v1.1';
const OFFLINE_URL = 'offline.html';
const API_CACHE_NAME = 'time-schedule-api-v1.1';

// 需要预缓存的资源
const PRECACHE_RESOURCES = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.json',
    './offline.html',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/toastr.js/latest/toastr.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/toastr.js/latest/toastr.min.js'
];

// 需要缓存的API路径
const API_PATHS = [
    '/api/',
    'https://api.github.com/'
];

// 安装事件 - 预缓存关键资源
self.addEventListener('install', event => {
    console.log('[Service Worker] 安装中...');
    
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('[Service Worker] 预缓存关键资源');
                return cache.addAll(PRECACHE_RESOURCES);
            })
            .then(() => {
                console.log('[Service Worker] 预缓存完成');
                return self.skipWaiting();
            })
            .catch(error => {
                console.error('[Service Worker] 安装失败:', error);
            })
    );
});

// 激活事件 - 清理旧缓存
self.addEventListener('activate', event => {
    console.log('[Service Worker] 激活中...');
    
    const cacheWhitelist = [CACHE_NAME, API_CACHE_NAME];
    
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (!cacheWhitelist.includes(cacheName)) {
                        console.log('[Service Worker] 删除旧缓存:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        })
        .then(() => {
            console.log('[Service Worker] 激活完成');
            return self.clients.claim();
        })
    );
});

// 获取事件 - 网络优先，缓存备用
self.addEventListener('fetch', event => {
    const requestUrl = new URL(event.request.url);
    
    // 跳过非GET请求
    if (event.request.method !== 'GET') return;
    
    // 跳过浏览器扩展
    if (requestUrl.protocol === 'chrome-extension:') return;
    
    // 处理API请求
    if (isApiRequest(event.request)) {
        event.respondWith(handleApiRequest(event.request));
        return;
    }
    
    // 处理静态资源请求
    event.respondWith(
        handleStaticRequest(event.request)
    );
});

// 判断是否为API请求
function isApiRequest(request) {
    return API_PATHS.some(path => request.url.includes(path));
}

// 处理API请求
function handleApiRequest(request) {
    return caches.open(API_CACHE_NAME)
        .then(cache => {
            return fetch(request)
                .then(response => {
                    // 缓存成功的API响应
                    if (response.status === 200) {
                        const responseToCache = response.clone();
                        cache.put(request, responseToCache);
                    }
                    return response;
                })
                .catch(() => {
                    // 网络失败时返回缓存
                    return cache.match(request)
                        .then(cachedResponse => {
                            if (cachedResponse) {
                                return cachedResponse;
                            }
                            return new Response(
                                JSON.stringify({ error: '网络连接失败' }),
                                { status: 503, headers: { 'Content-Type': 'application/json' } }
                            );
                        });
                });
        });
}

// 处理静态资源请求
function handleStaticRequest(request) {
    return caches.match(request)
        .then(cachedResponse => {
            // 如果有缓存且不是HTML，返回缓存
            if (cachedResponse && !request.url.includes('.html')) {
                return cachedResponse;
            }
            
            // 否则从网络获取
            return fetch(request)
                .then(response => {
                    // 只缓存成功的响应
                    if (!response || response.status !== 200 || response.type !== 'basic') {
                        return response;
                    }
                    
                    // 克隆响应以进行缓存
                    const responseToCache = response.clone();
                    
                    caches.open(CACHE_NAME)
                        .then(cache => {
                            cache.put(request, responseToCache);
                        });
                    
                    return response;
                })
                .catch(error => {
                    console.log('[Service Worker] 网络请求失败:', error);
                    
                    // 如果是HTML请求，返回离线页面
                    if (request.headers.get('accept').includes('text/html')) {
                        return caches.match(OFFLINE_URL);
                    }
                    
                    // 返回缓存的资源
                    return cachedResponse;
                });
        });
}

// 后台同步
self.addEventListener('sync', event => {
    console.log('[Service Worker] 后台同步:', event.tag);
    
    if (event.tag === 'sync-data') {
        event.waitUntil(syncOfflineData());
    }
});

// 同步离线数据
async function syncOfflineData() {
    try {
        // 从IndexedDB获取离线数据
        const offlineData = await getOfflineData();
        
        if (offlineData.length === 0) {
            console.log('[Service Worker] 没有需要同步的数据');
            return;
        }
        
        console.log(`[Service Worker] 开始同步 ${offlineData.length} 条数据`);
        
        // 发送到服务器
        const results = await Promise.all(
            offlineData.map(data => sendToServer(data))
        );
        
        // 清理已同步的数据
        await clearSyncedData(results);
        
        console.log('[Service Worker] 数据同步完成');
        
        // 发送通知
        self.registration.showNotification('时间管理系统', {
            body: `已同步 ${results.length} 条数据`,
            icon: './icon-192.png'
        });
        
    } catch (error) {
        console.error('[Service Worker] 同步失败:', error);
    }
}

// 从IndexedDB获取离线数据
async function getOfflineData() {
    // 这里应该从IndexedDB获取数据
    // 为了简化，我们返回一个空数组
    return [];
}

// 发送数据到服务器
async function sendToServer(data) {
    // 这里应该实现实际的服务器同步逻辑
    return new Promise(resolve => {
        setTimeout(() => resolve({ success: true, data }), 1000);
    });
}

// 清理已同步的数据
async function clearSyncedData(results) {
    // 清理成功的同步记录
    return Promise.resolve();
}

// 推送通知
self.addEventListener('push', event => {
    console.log('[Service Worker] 推送通知:', event);
    
    let data = {};
    if (event.data) {
        data = event.data.json();
    }
    
    const options = {
        body: data.body || '时间管理系统通知',
        icon: './icon-192.png',
        badge: './icon-192.png',
        vibrate: [100, 50, 100],
        data: {
            url: data.url || './',
            date: new Date().toISOString()
        },
        actions: [
            {
                action: 'open',
                title: '打开应用'
            },
            {
                action: 'close',
                title: '关闭'
            }
        ]
    };
    
    event.waitUntil(
        self.registration.showNotification('时间管理系统', options)
    );
});

// 通知点击事件
self.addEventListener('notificationclick', event => {
    console.log('[Service Worker] 通知被点击:', event.action);
    
    event.notification.close();
    
    if (event.action === 'open' || event.action === '') {
        event.waitUntil(
            clients.matchAll({ type: 'window', includeUncontrolled: true })
                .then(windowClients => {
                    // 如果已经有打开的窗口，聚焦它
                    for (const client of windowClients) {
                        if (client.url === './' && 'focus' in client) {
                            return client.focus();
                        }
                    }
                    
                    // 否则打开新窗口
                    if (clients.openWindow) {
                        return clients.openWindow(event.notification.data.url || './');
                    }
                })
        );
    }
});

// 定期更新缓存
self.addEventListener('periodicsync', event => {
    if (event.tag === 'update-cache') {
        event.waitUntil(updateCache());
    }
});

// 更新缓存
async function updateCache() {
    console.log('[Service Worker] 开始更新缓存');
    
    const cache = await caches.open(CACHE_NAME);
    const requests = await cache.keys();
    
    for (const request of requests) {
        try {
            // 跳过外部资源
            if (!request.url.startsWith(self.location.origin)) {
                continue;
            }
            
            const networkResponse = await fetch(request);
            if (networkResponse.ok) {
                await cache.put(request, networkResponse);
                console.log(`[Service Worker] 更新缓存: ${request.url}`);
            }
        } catch (error) {
            console.log(`[Service Worker] 更新缓存失败: ${request.url}`, error);
        }
    }
    
    console.log('[Service Worker] 缓存更新完成');
}

// 消息处理
self.addEventListener('message', event => {
    console.log('[Service Worker] 收到消息:', event.data);
    
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

console.log('[Service Worker] 已加载');