package com.lc.loaddemo.product;

public final class ProductMapper {

    private ProductMapper() {
    }

    public static ProductDto toDto(Product product) {
        return new ProductDto(
                product.getId(),
                product.getName(),
                product.getDescription(),
                product.getPriceCents(),
                product.getStock(),
                product.getCreatedAt()
        );
    }
}
