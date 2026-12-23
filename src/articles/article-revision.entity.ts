import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Author } from '../authors/author.entity';
import { Article } from './article.entity';

export type RevisionChange = 'created' | 'edited' | 'submitted' | 'published' | 'returned';

/** A snapshot of an article after every change: the audit trail. */
@Entity('article_revisions')
@Unique('uq_revision_number', ['articleId', 'revisionNumber'])
export class ArticleRevision {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'article_id', type: 'uuid' })
  articleId: string;

  @ManyToOne(() => Article, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'article_id' })
  article: Article;

  @Column({ name: 'revision_number' })
  revisionNumber: number;

  @Column({ type: 'varchar', length: 20 })
  change: RevisionChange;

  @Column()
  title: string;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ name: 'edited_by', type: 'uuid' })
  editedById: string;

  @ManyToOne(() => Author)
  @JoinColumn({ name: 'edited_by' })
  editedBy: Author;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
