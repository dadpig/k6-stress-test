// Reusable response checks. Each check writes into the built-in `checks` Rate
// metric via k6's `check()` — thresholds on `checks: rate>0.99` gate the run.

import { check } from 'k6';

// Assert a specific status code and (optionally) a JSON body predicate.
export function checkStatus(res, expected, label) {
  const name = label || `status is ${expected}`;
  return check(res, {
    [name]: (r) => r.status === expected,
  });
}

// 2xx-generic check for read endpoints.
export function checkOk(res, label = 'status 2xx') {
  return check(res, {
    [label]: (r) => r.status >= 200 && r.status < 300,
  });
}

// Assert the response parses as JSON and passes a body predicate.
export function checkJsonBody(res, predicate, label = 'body ok') {
  return check(res, {
    [label]: (r) => {
      try {
        const body = r.json();
        return predicate(body);
      } catch (_e) {
        return false;
      }
    },
  });
}

// Convenience for paginated list endpoints — a `content` array with items.
export function checkPagedList(res, label = 'paged list has content') {
  return checkJsonBody(
    res,
    (body) => Array.isArray(body.content) || Array.isArray(body),
    label,
  );
}
