const ApiError = require('../utils/ApiError');

/**
 * Validates req.body, req.query, and/or req.params with Zod schemas.
 */
function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    const errors = [];

    if (body) {
      const result = body.safeParse(req.body);
      if (!result.success) {
        errors.push(...formatIssues('body', result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (query) {
      const result = query.safeParse(req.query);
      if (!result.success) {
        errors.push(...formatIssues('query', result.error.issues));
      } else {
        req.query = result.data;
      }
    }

    if (params) {
      const result = params.safeParse(req.params);
      if (!result.success) {
        errors.push(...formatIssues('params', result.error.issues));
      } else {
        req.params = result.data;
      }
    }

    if (errors.length > 0) {
      return next(new ApiError(400, errors[0].message, errors));
    }

    return next();
  };
}

function formatIssues(source, issues) {
  return issues.map((issue) => ({
    source,
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

module.exports = validate;
