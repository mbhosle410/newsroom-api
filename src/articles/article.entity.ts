import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Author } from '../authors/author.entity';
import { Tag } from '../tags/tag.entity';
import { ArticleStatus } from './article-status';

@Entity('articles')
@Unique('uq_articles_slug', ['slug'])
// A partial index for the public list: only published rows, newest first.
@Index('ix_articles_published', ['publishedAt', 'id'], { where: "status = 'published'" })
export class Article {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  slug: string;

  @Column()
  title: string;

  @Column({ type: 'text', default: '' })
  summary: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'enum', enum: ArticleStatus, enumName: 'article_status', default: ArticleStatus.Draft })
  status: ArticleStatus;

  @Index('ix_articles_author_id')
  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  @ManyToOne(() => Author, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'author_id' })
  author: Author;

  @ManyToMany(() => Tag)
  @JoinTable({
    name: 'article_tags',
    joinColumn: { name: 'article_id' },
    inverseJoinColumn: { name: 'tag_id' },
  })
  tags: Tag[];

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  /** Goes up by one on every change. Clients send it back to detect lost updates. */
  @VersionColumn()
  version: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
