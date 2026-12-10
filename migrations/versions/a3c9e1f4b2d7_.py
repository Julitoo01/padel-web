"""Reservas de pista pendientes de pago

Revision ID: a3c9e1f4b2d7
Revises: 7d241b5d5a50
Create Date: 2026-12-09 07:40:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a3c9e1f4b2d7'
down_revision = '7d241b5d5a50'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('court_reservation', schema=None) as batch_op:
        batch_op.add_column(sa.Column('hold_expires_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('payment_session_id', sa.String(length=255), nullable=True))
        batch_op.create_index(batch_op.f('ix_court_reservation_payment_session_id'), ['payment_session_id'], unique=False)


def downgrade():
    with op.batch_alter_table('court_reservation', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_court_reservation_payment_session_id'))
        batch_op.drop_column('payment_session_id')
        batch_op.drop_column('hold_expires_at')
