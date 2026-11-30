const mongoose = require('mongoose');

/**
 * Mongoose plugin that adds soft-delete fields (deletedAt, deletedBy)
 * and filters out soft-deleted records by default on all standard queries.
 * Pass query option { includeDeleted: true } when deleted records must be inspected.
 */
function softDeletePlugin(schema) {
  schema.add({
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  });

  function applyNotDeletedFilter() {
    const options = this.getOptions ? this.getOptions() : {};
    const filter = this.getFilter ? this.getFilter() : {};

    if (options.includeDeleted === true) {
      return;
    }

    if (filter.deletedAt === undefined) {
      this.where({ deletedAt: null });
    }
  }

  const queryHooks = ['find', 'findOne', 'findOneAndUpdate', 'countDocuments', 'updateMany'];
  for (const hook of queryHooks) {
    schema.pre(hook, applyNotDeletedFilter);
  }

  schema.pre('aggregate', function filterDeletedInAggregate() {
    const options = this.options || {};
    if (options.includeDeleted === true) {
      return;
    }

    const pipeline = this.pipeline();
    const firstStage = pipeline[0];
    if (!firstStage || !firstStage.$match || firstStage.$match.deletedAt === undefined) {
      pipeline.unshift({ $match: { deletedAt: null } });
    }
  });

  schema.methods.softDelete = async function softDelete(actorId, session = null) {
    this.deletedAt = new Date();
    this.deletedBy = actorId || null;
    return this.save(session ? { session } : undefined);
  };
}

module.exports = softDeletePlugin;
