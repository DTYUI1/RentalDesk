from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ClientCreate(BaseModel):
    passport_no: str = Field(..., min_length=4, max_length=32)
    full_name: str = Field(..., min_length=1, max_length=255)
    phone: str = Field(default="", max_length=32)
    address: str = Field(default="", max_length=255)


class ClientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    passport_no: str
    full_name: str
    phone: str
    address: str
    created_at: datetime
