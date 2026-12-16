"""Pago de la inscripción a torneos (tournament_registration)

Revision ID: c7f3a9d2e614
Revises: b5e2d8c41f90
Create Date: 2026-12-16 01:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c7f3a9d2e614'
down_revision = 'b5e2d8c41f90'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('tournament_registration', schema=None) as batch_op:
        batch_op.add_column(sa.Column('hold_expires_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('payment_session_id', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('amount_paid', sa.Float(), nullable=True))
        batch_op.create_index(
            batch_op.f('ix_tournament_registration_payment_session_id'), ['payment_session_id'], unique=False
        )


def downgrade():
    with op.batch_alter_table('tournament_registration', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_tournament_registration_payment_session_id'))
        batch_op.drop_column('amount_paid')
        batch_op.drop_column('payment_session_id')
        batch_op.drop_column('hold_expires_at')
