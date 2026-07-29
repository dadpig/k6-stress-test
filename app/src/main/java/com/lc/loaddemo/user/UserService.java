package com.lc.loaddemo.user;

import com.lc.loaddemo.common.ConflictException;
import com.lc.loaddemo.common.NotFoundException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class UserService {

    private final UserRepository repository;

    public UserService(UserRepository repository) {
        this.repository = repository;
    }

    public UserDto get(Long id) {
        User user = repository.findById(id)
                .orElseThrow(() -> new NotFoundException("User not found: " + id));
        return UserMapper.toDto(user);
    }

    @Transactional
    public UserDto create(CreateUserRequest request) {
        if (repository.existsByEmail(request.email())) {
            throw new ConflictException("Email already registered: " + request.email());
        }
        User user = new User();
        user.setName(request.name());
        user.setEmail(request.email());
        try {
            User saved = repository.saveAndFlush(user);
            return UserMapper.toDto(saved);
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("Email already registered: " + request.email());
        }
    }

    User requireUser(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new NotFoundException("User not found: " + id));
    }
}
