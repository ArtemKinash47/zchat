import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'direct_chats'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('new')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.boolean('new').nullable()
    })
  }
}
