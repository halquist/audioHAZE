const httpError = (status, message) => {
  const err = new Error(message);
  err.title = message;
  err.errors = [message];
  err.status = status;
  return err;
};

const MAX_ID = 2147483647; // the largest a Postgres integer column holds

/** The row with this id, or a 404 rather than a database error. */
const findOr404 = async (Model, id, options) => {
  const number = typeof id === 'string' ? Number(id) : id;
  const valid = Number.isInteger(number) && number > 0 && number <= MAX_ID;
  const row = valid ? await Model.findByPk(number, options) : null;
  if (!row) throw httpError(404, `${Model.name} not found`);
  return row;
};

/** The same, and a 403 unless it belongs to this (signed in) user. */
const findOwned = async (Model, id, user) => {
  const row = await findOr404(Model, id);
  if (row.userId !== user.id) throw httpError(403, 'Unauthorized');
  return row;
};

module.exports = { httpError, findOr404, findOwned };
