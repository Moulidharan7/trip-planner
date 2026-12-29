const TARGET = "https://trippick.kc-api.workers.dev";
export default {
  fetch(request) {
    const url = new URL(request.url);
    return Response.redirect(TARGET + url.pathname + url.search, 301);
  },
};
