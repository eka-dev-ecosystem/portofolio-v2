export const shorthands = undefined;

export const up = async (pgm) => {
  pgm.createTable('exahome_configs', {
    id: {
      type: 'serial',
      primaryKey: true,
      notNull: true,
    },
    user_id: {
      type: 'uuid',
      notNull: true,
      unique: true,
      references: 'users(id)',
      onDelete: 'cascade',
    },
    base_url: {
      type: 'text',
      notNull: true,
    },
    secret_encrypted: {
      type: 'text',
      notNull: true,
    },
    secret_hint: {
      type: 'varchar(32)',
      notNull: true,
      default: '',
    },
    label: {
      type: 'varchar(100)',
      notNull: true,
      default: 'Home Server',
    },
    timeout_ms: {
      type: 'integer',
      notNull: true,
      default: 10000,
    },
    created_at: {
      type: 'timestamp with time zone',
      notNull: true,
      default: pgm.func('current_timestamp'),
    },
    updated_at: {
      type: 'timestamp with time zone',
      notNull: true,
      default: pgm.func('current_timestamp'),
    },
  });
};

export const down = async (pgm) => {
  pgm.dropTable('exahome_configs');
};
