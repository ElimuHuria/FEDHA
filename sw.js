// Network first, cached copy when offline. Only this site's own files.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      if (res.ok) caches.open("money-v1").then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});
