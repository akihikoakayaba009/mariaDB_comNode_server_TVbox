// src/utils/pagination.js
export const parsePagination = (req) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const offset = Math.max(parseInt(req.query.offset) || 0, 0);
  return { limit, offset };
};
