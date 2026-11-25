/**
 * Parse pagination params from query string.
 * @param {object} query - req.query
 * @param {number} [defaultLimit=10]
 * @returns {{ page: number, limit: number, offset: number }}
 */
export function parsePagination(query, defaultLimit = 10) {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

/**
 * Build a standard pagination meta object.
 * @param {number} total   - Total number of records
 * @param {number} page    - Current page
 * @param {number} limit   - Items per page
 * @returns {object}
 */
export function paginationMeta(total, page, limit) {
  const total_pages = Math.ceil(total / limit);
  return {
    total,
    total_pages,
    current_page: page,
    per_page: limit,
    has_next: page < total_pages,
    has_prev: page > 1,
  };
}

/**
 * Build a paginated response payload.
 * @param {Array}  items  - The page's data
 * @param {number} total  - Total record count
 * @param {number} page
 * @param {number} limit
 * @returns {{ items: Array, pagination: object }}
 */
export function paginatedData(items, total, page, limit) {
  return {
    items,
    pagination: paginationMeta(total, page, limit),
  };
}
