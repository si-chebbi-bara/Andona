// Last stops of the app. Register them AFTER every route and router.

// No route matched: answer JSON instead of Express's default HTML page.
export function notFound(req, res) {
  res.status(404).json({ error: "Not found" });
}

// Any error thrown or passed to next(err) ends up here.
// The client only gets a short message; details (stack, file paths) stay in the server log.
// Must keep 4 arguments, or Express will not treat it as an error handler.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  // 4xx errors come from the client (bad JSON = 400, body too big = 413); anything else is ours
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 413 ? "Request too large." : status === 500 ? "Server error." : "Bad request.",
  });
}
