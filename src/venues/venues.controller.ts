import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiParam } from '@nestjs/swagger';
import { VenuesService } from './venues.service.js';
import { AuthGuard } from '../auth/guards/auth.guards.js';
import { VenueInputDto } from './dto/venue-input.dto.js';
import { ListVenuesDto } from './dto/list-venues.dto.js';
import { VenueResponse } from './dto/venue.response.js';
import { venueExample } from '../common/swagger/samples.js';
import { ApiControllerTag } from '../common/decorators/api-controller-tag.decorator.js';
import {
  ApiCreate,
  ApiGet,
  ApiPaginatedList,
} from '../common/decorators/api-operation.decorator.js';
import {
  ApiNotFound,
  ApiValidationError,
} from '../common/decorators/api-error.decorator.js';

@ApiControllerTag('Venues')
@Controller('venues')
export class VenuesController {
  constructor(private readonly venuesService: VenuesService) {}

  @Get()
  @ApiPaginatedList({
    summary: 'List venues',
    description:
      'Returns venues, newest first. Pass q to match the name or city (case-insensitive). Paginated with page and limit; order is createdAt descending, then id.',
    responseDescription: 'One page of matching venues.',
    model: VenueResponse,
    example: [venueExample],
  })
  @ApiValidationError('page or limit failed validation.', [
    'limit must not be greater than 100',
  ])
  findAll(@Query() query: ListVenuesDto) {
    return this.venuesService.findAll(query);
  }

  @Get(':id')
  @ApiGet({
    summary: 'Get a venue by id',
    responseDescription: 'The venue.',
    model: VenueResponse,
    example: venueExample,
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    example: venueExample.id,
  })
  @ApiNotFound('No venue uses this id.', 'Venue not found')
  findOne(@Param('id') id: string) {
    return this.venuesService.findOne(id);
  }

  @Post()
  @UseGuards(AuthGuard)
  @ApiCreate({
    summary: 'Create a venue',
    description:
      'Stores a place snapshot, usually copied from a Google Maps search. Venues are shared location records and are not edited or deleted after they are created. Organizers normally send the same details on the event payload instead of calling this route.',
    responseDescription: 'Venue created.',
    model: VenueResponse,
    example: venueExample,
    protected: true,
  })
  @ApiValidationError('The body failed validation.', [
    'name must be longer than or equal to 3 characters',
  ])
  create(@Body() dto: VenueInputDto) {
    return this.venuesService.create(dto);
  }
}
