import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

/** A newsroom user. Created the first time someone signs in through Keycloak. */
@Entity('authors')
@Unique('uq_authors_keycloak_sub', ['keycloakSub'])
export class Author {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** The user's ID in Keycloak (the token's `sub` claim). */
  @Column({ name: 'keycloak_sub' })
  keycloakSub: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
