"""Pareja de torneo por id (tournament_registration.partner_id)

Revision ID: b5e2d8c41f90
Revises: a3c9e1f4b2d7
Create Date: 2026-12-12 08:30:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b5e2d8c41f90'
down_revision = 'a3c9e1f4b2d7'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('tournament_registration', schema=None) as batch_op:
        batch_op.add_column(sa.Column('partner_id', sa.Integer(), nullable=True))


def downgrade():
    with op.batch_alter_table('tournament_registration', schema=None) as batch_op:
        batch_op.drop_column('partner_id')
