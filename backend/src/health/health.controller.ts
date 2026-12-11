import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    const startedAt = Date.now();
    // `RENDER_GIT_COMMIT` est injecté par Render à l'exécution : c'est le seul moyen, côté client léger,
    // de savoir si l'image qui répond est bien celle du dernier push. Absent en local et hors Render.
    const commit = process.env.RENDER_GIT_COMMIT?.slice(0, 7);
    const branche = process.env.RENDER_GIT_BRANCH;
    const version = { ...(commit ? { commit } : {}), ...(branche ? { branche } : {}) };
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        service: 'mon-orientation-api',
        database: 'ok',
        uptimeSeconds: Math.round(process.uptime()),
        responseTimeMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        ...version,
      };
    } catch {
      throw new HttpException(
        {
          status: 'degraded',
          service: 'mon-orientation-api',
          database: 'unavailable',
          timestamp: new Date().toISOString(),
          ...version,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
