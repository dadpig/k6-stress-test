package com.lc.loaddemo.product;

import com.lc.loaddemo.common.NotFoundException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ProductService {

    private final ProductRepository repository;

    public ProductService(ProductRepository repository) {
        this.repository = repository;
    }

    public Page<ProductDto> list(Pageable pageable) {
        return repository.findAll(pageable).map(ProductMapper::toDto);
    }

    public ProductDto get(Long id) {
        Product product = repository.findById(id)
                .orElseThrow(() -> new NotFoundException("Product not found: " + id));
        return ProductMapper.toDto(product);
    }

    public Page<ProductDto> search(String q, Pageable pageable) {
        String term = q == null ? "" : q;
        return repository.searchByName(term, pageable).map(ProductMapper::toDto);
    }
}
