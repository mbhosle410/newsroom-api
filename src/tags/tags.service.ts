import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { slugify } from '../common/slug';
import { Tag } from './tag.entity';

@Injectable()
export class TagsService {
  constructor(@InjectRepository(Tag) private readonly tags: Repository<Tag>) {}

  list(): Promise<Tag[]> {
    return this.tags.find({ order: { name: 'ASC' } });
  }

  /** Turns tag names into Tag rows, creating any that don't exist yet. */
  async resolve(names: string[], manager: EntityManager = this.tags.manager): Promise<Tag[]> {
    const bySlug = new Map(names.map((name) => [slugify(name), name.trim()]));
    if (bySlug.size === 0) return [];
    await manager
      .createQueryBuilder()
      .insert()
      .into(Tag)
      .values([...bySlug].map(([slug, name]) => ({ slug, name })))
      .orIgnore() // ON CONFLICT DO NOTHING: an existing tag keeps its name
      .execute();
    return manager.find(Tag, { where: { slug: In([...bySlug.keys()]) }, order: { slug: 'ASC' } });
  }
}
