import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { Author } from './author.entity';

@Injectable()
export class AuthorsService {
  constructor(@InjectRepository(Author) private readonly authors: Repository<Author>) {}

  /**
   * Finds the author for a signed-in user, creating them on first sign-in.
   * INSERT ... ON CONFLICT DO UPDATE is one atomic statement, so two first
   * requests at the same time can't create two rows.
   */
  async fromUser(user: AuthUser, manager: EntityManager = this.authors.manager): Promise<Author> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(Author)
      .values({ keycloakSub: user.sub, name: user.name, email: user.email })
      .orUpdate(['name', 'email'], ['keycloak_sub'])
      .execute();
    return manager.findOneByOrFail(Author, { keycloakSub: user.sub });
  }
}
